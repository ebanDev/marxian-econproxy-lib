import type { EconProxyConfig } from '../types';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

export class Logger {
  private level: LogLevel;

  constructor(config: { logLevel?: 'debug' | 'info' | 'warn' | 'error' } = {}) {
    this.level = LogLevel[config.logLevel?.toUpperCase() as keyof typeof LogLevel] ?? LogLevel.INFO;
  }

  setLevel(level: 'debug' | 'info' | 'warn' | 'error') {
    this.level = LogLevel[level.toUpperCase() as keyof typeof LogLevel] ?? LogLevel.INFO;
  }

  private shouldLog(level: LogLevel): boolean {
    return level >= this.level;
  }

  private formatMessage(level: string, message: string, ...args: any[]): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] ${level}: ${message}`;
  }

  debug(message: string, ...args: any[]): void {
    if (this.shouldLog(LogLevel.DEBUG)) {
      console.debug(this.formatMessage('DEBUG', message), ...args);
    }
  }

  info(message: string, ...args: any[]): void {
    if (this.shouldLog(LogLevel.INFO)) {
      console.info(this.formatMessage('INFO', message), ...args);
    }
  }

  warn(message: string, ...args: any[]): void {
    if (this.shouldLog(LogLevel.WARN)) {
      console.warn(this.formatMessage('WARN', message), ...args);
    }
  }

  error(message: string, ...args: any[]): void {
    if (this.shouldLog(LogLevel.ERROR)) {
      console.error(this.formatMessage('ERROR', message), ...args);
    }
  }
}

// Default logger instance
export const logger = new Logger();

export function configureLogger(level?: 'debug' | 'info' | 'warn' | 'error') {
  if (level) logger.setLevel(level);
  return logger;
}
