import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
export declare function buildAllowedOrigins(envFrontendUrl?: string | undefined): (string | RegExp)[];
export declare function buildCorsOptions(envFrontendUrl?: string | undefined): CorsOptions;
