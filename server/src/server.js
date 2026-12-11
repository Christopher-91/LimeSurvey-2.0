import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

import { app } from './app.js';
import { prisma } from './config/db.js';
import { logger } from './config/logger.js';

const PORT = process.env.PORT || 5001;
let server;

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down backend server...');
  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
  } catch (err) {
    logger.error(err, 'Error during shutdown:');
  }

  if (signal === 'SIGUSR2') {
    process.kill(process.pid, 'SIGUSR2');
  } else {
    process.exit(0);
  }
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGUSR2', () => shutdown('SIGUSR2'));

async function startServer() {
  try {
    // Verify database connection
    await prisma.$connect();
    logger.info('Connected to PostgreSQL Database via Prisma.');

    server = app.listen(PORT, () => {
      logger.info(` LimeSurvey Modern Backend API running on http://localhost:${PORT}`);
      logger.info(` OpenAPI / Swagger Documentation available at http://localhost:${PORT}/api/docs`);
    });

    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`Port ${PORT} is already in use. Stop the conflicting process before restarting.`);
      } else {
        logger.error(error, 'HTTP server error:');
      }
      process.exit(1);
    });
  } catch (error) {
    logger.error(error, 'Failed to start backend server:');
    process.exit(1);
  }
}

startServer();
