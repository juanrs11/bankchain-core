import { Test, TestingModule } from '@nestjs/testing'
import { WhatsAppController } from './whatsapp.controller'
import { WhatsAppService } from './whatsapp.service'

describe('WhatsAppController', () => {
  let controller: WhatsAppController

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WhatsAppController],
      providers: [
        {
          provide: WhatsAppService,
          useValue: {
            handleMessage: jest.fn(),
          },
        },
      ],
    }).compile()

    controller = module.get<WhatsAppController>(WhatsAppController)
  })

  it('should be defined', () => {
    expect(controller).toBeDefined()
  })
})