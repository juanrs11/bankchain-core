import { Module } from '@nestjs/common'
import { BLOCKCHAIN_ADAPTER } from './blockchain.interface'
import { SolanaAdapter } from './adapters/solana.adapter'

@Module({
  providers: [
    {
      provide: BLOCKCHAIN_ADAPTER,
      useClass: SolanaAdapter,
    },
  ],
  exports: [BLOCKCHAIN_ADAPTER],
})
export class BlockchainModule {}