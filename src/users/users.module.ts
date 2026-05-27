import { Module } from '@nestjs/common'
import { UsersService } from './users.service'
import { PrismaModule } from '../../prisma/prisma.module'
import { BlockchainModule } from '../blockchain/blockchain.module'
import { UsersController } from './users.controller'

@Module({
  imports: [PrismaModule, BlockchainModule],
  controllers:[UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}