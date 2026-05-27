export const BLOCKCHAIN_ADAPTER = 'BLOCKCHAIN_ADAPTER'

/**
 * Custodial model: el banco actúa como custodio de todos los tokens.
 * Los usuarios no firman transacciones directamente — el payer del banco
 * ejecuta todas las transferencias on-chain en nombre de los usuarios.
 * fromPublicKey se recibe por contrato de interfaz pero en la implementación
 * actual (SolanaAdapter) siempre transfiere desde el ATA del banco.
 */
export interface BlockchainAdapter {
  mintToUser(toPublicKey: string, amount: number): Promise<{
    success: boolean
    txHash?: string
    error?: string
  }>

  transfer(
    fromPublicKey: string,
    toPublicKey: string,
    amount: number,
    fromPrivateKey: string,  // ← banco la pasa, usuario no la ve nunca
  ): Promise<{
    success: boolean
    txHash?: string
    error?: string
  }>

  checkTransaction(txHash: string): Promise<TransactionCheckResult>
}

export type TransactionCheckResult =
  | { status: 'confirmed' }
  | { status: 'pending' }
  | { status: 'failed'; reason?: string }