import {
  CooldownDurationType,
  PenaltyFeeType,
  VolatilityDecayPeriodType,
  VolatilityMultiplierType,
  VolatilityTriggerType,
} from '@enums';
import { evmAddressSchema } from '@schema/common/evm-address.schema';
import { z } from 'zod';
import { rewardTokenDividendsSchema } from './reward-token-dividends';

/** API-WIRE `fees.v4` (Fee Builder) of `/create-flash` and `/create-lbp`. */
export const v4FeesApiSchema = z
  .object({
    liquidity: z.number().min(0).max(10),
    buyback: z.number().min(0).max(10),
    rewardsPct: z.number().min(0).max(10),
    walletThreshold: rewardTokenDividendsSchema.optional(),
    customWallets: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        address: evmAddressSchema,
        pct: z.number(),
      }),
    ),
    feeThreshold: z.number(),
    tieredFeesEnabled: z.boolean().optional(),
    dynamicFees: z
      .object({
        hasHookDynamicFee: z.boolean(),
        volatilityDecayPeriod: z.enum(VolatilityDecayPeriodType).optional(),
        volatilityMultiplier: z.enum(VolatilityMultiplierType).optional(),
        volatilityTrigger: z.enum(VolatilityTriggerType).optional(),
      })
      .optional(),
    cooldownProtection: z
      .object({
        cooldownDuration: z.enum(CooldownDurationType),
        penaltyFee: z.enum(PenaltyFeeType),
      })
      .optional(),
    buyLimits: z
      .object({
        protectPeriod: z.number(),
        maxBuyPerOrigin: z.number(),
        isHookWhitelist: z.boolean(),
        whitelistWallets: z.array(evmAddressSchema).optional(),
        maxBuyAmountPerWhitelistedUser: z.number().optional(),
      })
      .optional(),
    mevProtectionEnabled: z.boolean().optional(),
  })
  .optional();
