import { EvmDexType } from '@enums';
import {
  evmAddressSchema,
  evmChainIdSchema,
  evmRobinhoodLaunchOptionsSchema,
  metadataUrlSchema,
  packageIndexSchema,
  refineRobinhoodLaunchOptions,
  saleTimeSchema,
  v4FeesApiSchema,
} from '@schema/common';
import { z } from 'zod';

/**
 * API-WIRE schema for the based.bid `/create-lbp` endpoint payload. Built internally by
 * `createLbp` from validated `evmLbpCreateSchema` (./sdk.ts) input - notably swaps the
 * sdk's `LaunchPackageType` enum for a numeric `packageIndex`, and the sdk's local
 * `metadata` (with a `logo` file path) for an uploaded `metadataUrl`.
 *
 * Optional Robinhood fields (`rwa`, `tokenOption` / flat cooldown+stock fields,
 * `dex.baseToken`) select CREATE2 bytecode variants and ABI tails; omit for defaults.
 */
export const evmLbpCreateApiSchema = z
  .object({
    package: packageIndexSchema,
    chainId: evmChainIdSchema,
    creatorAddress: evmAddressSchema,
    token: z.object({
      name: z.string().max(100, 'Token name must be less than 100 characters'),
      symbol: z
        .string()
        .max(100, 'Token symbol must be less than 100 characters'),
      totalSupply: z.number().min(1, 'Total supply must be greater than 0'),
      initialBuyAmount: z.number().min(0),
      metadataUrl: metadataUrlSchema,
    }),
    sale: z.object({
      boardId: z.string().optional(),
      marketCap: z
        .number()
        .min(1, 'Market cap must be greater than 0')
        .max(10000000, 'Market cap must be less than 10M'),
      startTime: saleTimeSchema(),
      maxAllocationPerUser: z.number().optional(),
      maxAllocationPerWhitelistedUser: z.number().optional(),
      delayTradeTime: z.number(),
      whitelistedAddresses: z.array(
        z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid EVM address'),
      ),
      softCap: z
        .object({
          amount: z.number(),
          endTime: saleTimeSchema(),
        })
        .optional(),
    }),
    dex: z.object({
      version: z.enum(EvmDexType),
      feeTier: z.number().min(1).max(10),
      baseToken: evmAddressSchema
        .optional()
        .describe(
          'Quote / raise token address; address(0) = native ETH path. Robinhood optional.',
        ),
    }),
    fees: z.object({
      // Percentage values, 1 = 1%.
      buyPoolCreator: z.number().min(0).max(10),
      sellPoolCreator: z.number().min(0).max(10),
      buyReferral: z.number().min(0).max(10),
      graduation: z.number().min(0).max(10),
      v4: v4FeesApiSchema,
    }),
    ...evmRobinhoodLaunchOptionsSchema.shape,
  })
  .superRefine(refineRobinhoodLaunchOptions);

export type CreateLbpEvmApi = z.infer<typeof evmLbpCreateApiSchema>;
