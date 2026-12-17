import { EvmDexType } from '@enums';
import {
  evmAddressSchema,
  evmChainIdSchema,
  evmRobinhoodLaunchOptionsSchema,
  metadataUrlSchema,
  refineRobinhoodLaunchOptions,
  v4FeesApiSchema,
} from '@schema/common';
import { z } from 'zod';

export const distributionAmountUnitSchema = z.enum(['percent', 'usd']);

/**
 * API-WIRE schema for the based.bid `/create-flash` endpoint payload. This is NOT what
 * callers construct directly - `createEvmFlashToken` builds this shape internally from
 * validated `createEvmFlashTokenSchema` (sdk.ts) input plus derived values (e.g. an
 * uploaded `metadataUrl` in place of the sdk's local `logo` path). Used to validate the
 * outgoing request before it's sent to the API.
 *
 * Optional Robinhood fields (`rwa`, `tokenOption` / flat cooldown+stock fields,
 * `dex.baseToken`) select CREATE2 bytecode variants and ABI tails; omit for defaults.
 */
export const evmFlashTokenCreateApiSchema = z
  .object({
    chainId: evmChainIdSchema,
    creatorAddress: evmAddressSchema,
    initialAmountPercent: z.number().min(0).max(99).optional(),
    distributionWallets: z.array(evmAddressSchema).optional(),
    distributionAmounts: z.array(z.number()).optional(),
    distributionAmountUnit: distributionAmountUnitSchema.optional(),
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
      maxWalletAmountPercent: z.number(),
      maxTxAmountPercent: z.union([
        z.literal(0.001),
        z.literal(0.01),
        z.literal(0.1),
        z.literal(1),
        z.literal(2.5),
        z.literal(5),
      ]),
      protectBlocks: z.union([
        z.literal(10),
        z.literal(20),
        z.literal(30),
        z.literal(40),
        z.literal(60),
        z.literal(120),
      ]),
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
    fees: z
      .object({
        v4: v4FeesApiSchema,
      })
      .optional(),
    ...evmRobinhoodLaunchOptionsSchema.shape,
  })
  .refine(
    (data) => {
      const walletCount = data.distributionWallets?.length ?? 0;
      const amountCount = data.distributionAmounts?.length ?? 0;
      return walletCount === amountCount;
    },
    {
      message:
        'distributionWallets and distributionAmounts must be the same length',
      path: ['distributionAmounts'],
    },
  )
  .superRefine(refineRobinhoodLaunchOptions);

export type DistributionAmountUnit = z.infer<
  typeof distributionAmountUnitSchema
>;

export type CreateFlashTokenEvmApi = z.infer<
  typeof evmFlashTokenCreateApiSchema
>;
