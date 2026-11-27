import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { drizzle, MySql2Database } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import { DatabaseConfig, ServerConfig } from '../config/configuration';
import * as schema from './schema';

export const DrizzleAsyncProvider = 'DrizzleAsyncProvider';

type CallbackConnection = {
  query: (sql: string, callback: (error: unknown) => void) => void;
};

export const drizzleProvider = [
  {
    provide: DrizzleAsyncProvider,
    inject: [ConfigService],
    useFactory: (configService: ConfigService<ServerConfig>) => {
      const databaseConfig = configService.get<DatabaseConfig>('database')!;
      const pool = mysql.createPool({
        uri: databaseConfig.url,
        connectionLimit: 5,
      });
      // TIMESTAMP columns come back in the session's time zone: UTC on every
      // connection, so they read the same whatever the server's own zone
      // (the event hands over mysql2's callback connection, not the promise
      // one its types suggest)
      pool.on('connection', (connection) => {
        (connection as unknown as CallbackConnection).query(
          "SET time_zone = '+00:00'",
          () => {},
        );
      });

      return drizzle({ client: pool, mode: 'default', schema });
    },
  },
];

export const InjectDrizzle = () => Inject(DrizzleAsyncProvider);

export type DatabaseProvider = MySql2Database<typeof schema> & {
  $client: mysql.Pool;
};
