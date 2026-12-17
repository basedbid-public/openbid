import { IpfsUploadType } from '@enums';
import { IpfsUploadApiResponse } from '@interfaces';
import { readFileSync } from 'fs';
import { BasedBidApi } from './based-bid-api';

export class IpfsUpload {
  static async uploadMetadata(params: object, isSandboxMode: boolean) {
    console.log('Uploading metadata to IPFS...');

    const url = await this._upload(
      IpfsUploadType.JSON,
      JSON.stringify(params),
      isSandboxMode,
    );

    console.log('Metadata uploaded:', url);
    return url;
  }

  static async uploadImage(
    filePath: string,
    isSandboxMode: boolean,
  ): Promise<string> {
    console.log('Uploading image to IPFS...');

    const fileBuffer = readFileSync(filePath);
    const fileName = filePath.split('/').pop();
    if (!fileName) {
      throw new Error('IPFS Error - Image file not found');
    }

    const formData = new FormData();
    formData.append('file', new Blob([fileBuffer]), fileName);

    const url = await this._upload(
      IpfsUploadType.IMAGE,
      formData,
      isSandboxMode,
    );

    console.log('Image uploaded:', url);
    return url;
  }

  static async _upload(
    type: IpfsUploadType,
    body: string | FormData,
    isSandboxMode: boolean,
  ) {
    const baseUrl = BasedBidApi.sdkApiUrl(isSandboxMode);
    const isJson = type === IpfsUploadType.JSON;

    const response = await BasedBidApi.post(
      `${baseUrl}/upload${isJson ? '/json' : ''}`,
      body,
      isJson ? { 'Content-Type': 'application/json' } : {},
    );

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(errorBody);

      switch (response.status) {
        case 401:
          throw new Error(`IPFS Error - Invalid API key provided`);
        case 403:
          throw new Error(
            `IPFS Error - API key does not match the board in the request`,
          );
        case 413:
          throw new Error(
            `IPFS Error - Upload too large (max 5MB for images, 1MB for JSON)`,
          );
        case 429:
          throw new Error(`IPFS Error - Rate Limit Exceeded, try again later`);
        default:
          throw new Error(`IPFS Error`);
      }
    }

    const json = (await response.json()) as IpfsUploadApiResponse;

    return json.response.url;
  }
}
