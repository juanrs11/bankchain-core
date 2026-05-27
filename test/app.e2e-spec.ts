import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import * as request from 'supertest'
import { AppModule } from './../src/app.module'
import { createTestApp } from './setup-e2e'

describe('AppController (e2e)', () => {
  let app

  beforeAll(async () => {
    const setup = await createTestApp()
    app = setup.app
  })

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!')
  })

  afterAll(async () => {
    await app.close()
  })
})