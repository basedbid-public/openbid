import { SolanaApiResponse } from '@interfaces';

export interface CreateSolanaLbpApiResponse extends SolanaApiResponse {
  mintAddress: string;
  metadataUrl?: string;
  txCost?: {
    currency: string;
    totalRequired: {
      lamports: string;
      sol: string;
    };
  };
}
