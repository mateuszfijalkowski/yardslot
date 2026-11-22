import {
  yardImpactQuerySchema,
  yardImpactResponseSchema,
  closureListQuerySchema,
  closureRequestSchema,
  closureResponseSchema,
  yardInfoResponseSchema,
  updateOperatingHoursRequestSchema,
  updateYardRequestSchema,
  uuidSchema,
  yardResponseSchema,
} from '@yardslot/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class YardResponseDto extends createZodDto(yardResponseSchema) {}
export class YardListResponseDto extends createZodDto(z.array(yardResponseSchema)) {}
export class YardInfoResponseDto extends createZodDto(yardInfoResponseSchema) {}
export class UpdateYardRequestDto extends createZodDto(updateYardRequestSchema) {}
export class UpdateOperatingHoursRequestDto extends createZodDto(
  updateOperatingHoursRequestSchema,
) {}
export class ClosureRequestDto extends createZodDto(closureRequestSchema) {}
export class ClosureResponseDto extends createZodDto(closureResponseSchema) {}
export class ClosureListResponseDto extends createZodDto(z.array(closureResponseSchema)) {}
export class ClosureListQueryDto extends createZodDto(closureListQuerySchema) {}
export class YardImpactQueryDto extends createZodDto(yardImpactQuerySchema) {}
export class YardImpactResponseDto extends createZodDto(yardImpactResponseSchema) {}

export class YardIdParamDto extends createZodDto(z.object({ id: uuidSchema })) {}
export class ClosureIdParamDto extends createZodDto(
  z.object({ id: uuidSchema, closureId: uuidSchema }),
) {}
