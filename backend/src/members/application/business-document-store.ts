export const BUSINESS_DOCUMENT_STORE = Symbol("BUSINESS_DOCUMENT_STORE");

export interface BusinessDocumentStore {
  save(key: string, document: Buffer): Promise<void>;
  remove(key: string): Promise<void>;
}
