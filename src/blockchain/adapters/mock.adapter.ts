import { BlockchainAdapter, TransactionCheckResult } from '../blockchain.interface'

export class MockBlockchainAdapter implements BlockchainAdapter {
  async mintToUser(_toPublicKey: string, _amount: number) {
    return {
      success: true,
      txHash: `mock_mint_${Date.now()}`,
    }
  }

  async transfer(
    _fromPublicKey: string,
    _toPublicKey: string,
    _amount: number,
    _fromPrivateKey: string,
  ) {
    return {
      success: true,
      txHash: `mock_tx_${Date.now()}`,
    }
  }

  async checkTransaction(_txHash: string): Promise<TransactionCheckResult> {
    return { status: 'confirmed' }
  }
}