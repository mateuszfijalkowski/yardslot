import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CarrierCompanyResponse,
  CreateCarrierCompanyRequest,
  DriverRequest,
  TruckRequest,
  UpdateCarrierCompanyRequest,
} from '@yardslot/shared';
import { ClockService } from '../../common/clock/clock.js';
import { AppException, ErrorCode, notFound } from '../../common/http/app-exception.js';
import { type CarrierCompany, Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser, RequestMeta } from '../auth/auth.types.js';
import { localDateOf } from '../availability/domain/local-time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dateOnly, evaluateEligibility } from './carrier-verification.js';

type CompanyWithCount = CarrierCompany & { _count: { users: number } };

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * Firmy przewozowe (admin) oraz dane firmy, kierowcy i lawety (panel przewoźnika).
 * Przewoźnik widzi i zmienia wyłącznie zasoby własnej firmy – obce identyfikatory dają 404 (IDOR).
 */
@Injectable()
export class CarriersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  /** „Dziś” w strefie placu (daty umów i polis to dni kalendarzowe). */
  private async today(): Promise<string> {
    const yard = await this.prisma.yard.findFirst({ select: { timezone: true } });
    return localDateOf(this.clock.now(), yard?.timezone ?? 'Europe/Warsaw');
  }

  async toResponse(company: CompanyWithCount, today?: string): Promise<CarrierCompanyResponse> {
    return {
      id: company.id,
      name: company.name,
      nip: company.nip,
      status: company.status,
      contractValidUntil: dateOnly(company.contractValidUntil),
      ocpInsurer: company.ocpInsurer,
      ocpPolicyNumber: company.ocpPolicyNumber,
      ocpSumInsured: Number(company.ocpSumInsured),
      ocpValidUntil: dateOnly(company.ocpValidUntil),
      contactEmail: company.contactEmail,
      phone: company.phone,
      notes: company.notes,
      eligibility: evaluateEligibility(company, today ?? (await this.today())),
      userCount: company._count.users,
      createdAt: company.createdAt.toISOString(),
    };
  }

  // ───────────────────────────── Admin ─────────────────────────────

  async list(): Promise<CarrierCompanyResponse[]> {
    const [companies, today] = await Promise.all([
      this.prisma.carrierCompany.findMany({
        include: { _count: { select: { users: true } } },
        orderBy: { name: 'asc' },
      }),
      this.today(),
    ]);
    return Promise.all(companies.map((c) => this.toResponse(c, today)));
  }

  async get(id: string): Promise<CompanyWithCount> {
    const company = await this.prisma.carrierCompany.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!company) throw notFound('Nie znaleziono firmy przewozowej.');
    return company;
  }

  async create(dto: CreateCarrierCompanyRequest, actor: AuthUser, meta: RequestMeta) {
    try {
      const company = await this.prisma.carrierCompany.create({
        data: {
          ...dto,
          notes: dto.notes ?? null,
          contractValidUntil: toDate(dto.contractValidUntil),
          ocpValidUntil: toDate(dto.ocpValidUntil),
        },
        include: { _count: { select: { users: true } } },
      });
      await this.audit.log({
        action: 'admin.carrier.created',
        entityType: 'CarrierCompany',
        entityId: company.id,
        actorUserId: actor.id,
        ip: meta.ip,
      });
      return this.toResponse(company);
    } catch (error) {
      throw this.mapUnique(error);
    }
  }

  async update(id: string, dto: UpdateCarrierCompanyRequest, actor: AuthUser, meta: RequestMeta) {
    await this.get(id);
    try {
      const company = await this.prisma.carrierCompany.update({
        where: { id },
        data: {
          ...dto,
          ...(dto.contractValidUntil && { contractValidUntil: toDate(dto.contractValidUntil) }),
          ...(dto.ocpValidUntil && { ocpValidUntil: toDate(dto.ocpValidUntil) }),
        },
        include: { _count: { select: { users: true } } },
      });
      await this.audit.log({
        action: 'admin.carrier.updated',
        entityType: 'CarrierCompany',
        entityId: id,
        actorUserId: actor.id,
        ip: meta.ip,
        metadata: {
          fields: Object.keys(dto).filter(
            (k) => dto[k as keyof UpdateCarrierCompanyRequest] !== undefined,
          ),
        },
      });
      return this.toResponse(company);
    } catch (error) {
      throw this.mapUnique(error);
    }
  }

  private mapUnique(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.CONFLICT,
        'Firma z tym NIP-em już istnieje.',
        [{ path: 'nip', code: 'custom', message: 'Ten NIP jest już w bazie.' }],
      );
    }
    return error;
  }

  // ───────────────────────────── Panel przewoźnika ─────────────────────────────

  private companyOf(user: AuthUser): string {
    if (!user.carrierCompanyId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.FORBIDDEN,
        'Konto przewoźnika nie jest przypisane do firmy.',
      );
    }
    return user.carrierCompanyId;
  }

  async ownCompany(user: AuthUser) {
    return this.toResponse(await this.get(this.companyOf(user)));
  }

  listDrivers(user: AuthUser) {
    return this.prisma.carrierDriver.findMany({
      where: { carrierCompanyId: this.companyOf(user) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, phone: true },
    });
  }

  createDriver(user: AuthUser, dto: DriverRequest) {
    return this.prisma.carrierDriver.create({
      data: { carrierCompanyId: this.companyOf(user), name: dto.name, phone: dto.phone },
      select: { id: true, name: true, phone: true },
    });
  }

  async updateDriver(user: AuthUser, id: string, dto: DriverRequest) {
    await this.ownDriver(user, id);
    return this.prisma.carrierDriver.update({
      where: { id },
      data: { name: dto.name, phone: dto.phone },
      select: { id: true, name: true, phone: true },
    });
  }

  async deleteDriver(user: AuthUser, id: string) {
    await this.ownDriver(user, id);
    await this.prisma.carrierDriver.delete({ where: { id } });
  }

  private async ownDriver(user: AuthUser, id: string) {
    const found = await this.prisma.carrierDriver.findFirst({
      where: { id, carrierCompanyId: this.companyOf(user) },
      select: { id: true },
    });
    if (!found) throw notFound('Nie znaleziono kierowcy.');
  }

  listTrucks(user: AuthUser) {
    return this.prisma.carrierTruck.findMany({
      where: { carrierCompanyId: this.companyOf(user) },
      orderBy: { truckPlate: 'asc' },
      select: { id: true, truckPlate: true, trailerPlate: true },
    });
  }

  createTruck(user: AuthUser, dto: TruckRequest) {
    return this.prisma.carrierTruck.create({
      data: {
        carrierCompanyId: this.companyOf(user),
        truckPlate: dto.truckPlate,
        trailerPlate: dto.trailerPlate ?? null,
      },
      select: { id: true, truckPlate: true, trailerPlate: true },
    });
  }

  async updateTruck(user: AuthUser, id: string, dto: TruckRequest) {
    await this.ownTruck(user, id);
    return this.prisma.carrierTruck.update({
      where: { id },
      data: { truckPlate: dto.truckPlate, trailerPlate: dto.trailerPlate ?? null },
      select: { id: true, truckPlate: true, trailerPlate: true },
    });
  }

  async deleteTruck(user: AuthUser, id: string) {
    await this.ownTruck(user, id);
    await this.prisma.carrierTruck.delete({ where: { id } });
  }

  private async ownTruck(user: AuthUser, id: string) {
    const found = await this.prisma.carrierTruck.findFirst({
      where: { id, carrierCompanyId: this.companyOf(user) },
      select: { id: true },
    });
    if (!found) throw notFound('Nie znaleziono lawety.');
  }
}
