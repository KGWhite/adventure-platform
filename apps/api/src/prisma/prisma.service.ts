import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { type Prisma, PrismaClient } from '@prisma/client';

// More than the connection pool holds, so every connection is tried
const POOL_PROBES = 32;

const CONNECTION_LOST = /Error in PostgreSQL connection|closed the connection/;

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'error'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private isDropping = false;

  constructor() {
    super({ log: [{ emit: 'event', level: 'error' }] });
    this.$on('error', ({ message }) => {
      if (CONNECTION_LOST.test(message)) void this.dropDeadConnections();
    });
  }

  /**
   * After the database goes away, Prisma keeps its dead connections and drops
   * one per failed query, so the first requests after a database restart would
   * fail too. Failing on purpose, all at once, leaves only good connections.
   */
  private async dropDeadConnections() {
    if (this.isDropping) return;
    this.isDropping = true;
    this.logger.warn('PostgreSQL closed the connection; dropping dead connections');
    let foundDead = true;
    while (foundDead) {
      // All connections close within moments of each other
      await new Promise((resolve) => setTimeout(resolve, 200));
      const probes = await Promise.allSettled(
        // Slow enough to use every pooled connection at the same time; the
        // cast is there because Prisma cannot read the void it returns
        Array.from({ length: POOL_PROBES }, () => this.$queryRaw`SELECT pg_sleep(0.05)::text`),
      );
      foundDead = probes.some(
        (probe) => probe.status === 'rejected' && CONNECTION_LOST.test(String(probe.reason)),
      );
    }
    this.isDropping = false;
  }

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      await this.$connect();
      this.logger.log('Prisma successfully connected to PostgreSQL database');
    } catch (error) {
      this.logger.error('Prisma failed to connect to PostgreSQL database', error);
      throw error;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
