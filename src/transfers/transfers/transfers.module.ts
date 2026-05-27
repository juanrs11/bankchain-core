import { Module } from '@nestjs/common';
import { TransfersService } from './transfers.service';
import { TransfersController } from './transfers.controller';
import { PrismaService } from '../../../prisma/prisma.service';
import { BlockchainModule } from '../../blockchain/blockchain.module'; // adjust path

@Module({
  imports: [BlockchainModule], // <-- important
  controllers: [TransfersController],
  providers: [TransfersService, PrismaService],
  exports: [TransfersService],
})
export class TransfersModule {}
