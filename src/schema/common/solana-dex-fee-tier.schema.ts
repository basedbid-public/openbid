import z from 'zod';

/**
 * The index means a different fee on each DEX:
 * Meteora 0 = 1%, 1 = 2%, 2 = 4%, 3 = 6%
 * Raydium 0 = 0.25% (devnet only), 1 = 1%, 2 = 2%, 3 = 4%
 */
export const solanaDexFeeTierSchema = z
  .enum(['0', '1', '2', '3'])
  .describe(
    'DEX fee tier index. Meteora: "0"=1%, "1"=2%, "2"=4%, "3"=6%. Raydium: "0"=0.25% (devnet only), "1"=1%, "2"=2%, "3"=4%',
  );
