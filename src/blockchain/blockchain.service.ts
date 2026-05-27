// import { Injectable, Inject } from '@nestjs/common'
// import { BlockchainAdapter, BLOCKCHAIN_ADAPTER } from './blockchain.interface'

// @Injectable()
// export class BlockchainService implements BlockchainAdapter {
//   constructor(
//     @Inject(BLOCKCHAIN_ADAPTER)
//     private readonly adapter: BlockchainAdapter,
//   ) {}

//   async transfer(fromPublicKey: string, toPublicKey: string, amount: number) {
//     return this.adapter.transfer(fromPublicKey, toPublicKey, amount)
//   }

//   async checkTransaction(txHash: string) {
//     return this.adapter.checkTransaction(txHash)
//   }
// }