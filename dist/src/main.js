"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildAllowedOrigins = buildAllowedOrigins;
exports.buildCorsOptions = buildCorsOptions;
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
function buildAllowedOrigins(envFrontendUrl = process.env.FRONTEND_URL) {
    const allowedOrigins = [
        'https://credimanage-frontend.vercel.app',
        'https://localhost',
        'capacitor://localhost',
        'http://localhost',
        'http://localhost:3000',
        'http://localhost:5173',
        'https://credimanage-frontend-5u4rn8f0j-credimanage.vercel.app',
        /\.vercel\.app$/,
    ];
    if (envFrontendUrl) {
        envFrontendUrl.split(',').forEach((origin) => {
            const trimmed = origin.trim();
            if (trimmed && trimmed !== '*' && !allowedOrigins.includes(trimmed)) {
                allowedOrigins.push(trimmed);
            }
        });
    }
    return allowedOrigins;
}
function buildCorsOptions(envFrontendUrl = process.env.FRONTEND_URL) {
    return {
        origin: buildAllowedOrigins(envFrontendUrl),
        methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'Accept',
            'Origin',
            'X-Requested-With',
        ],
        credentials: true,
        preflightContinue: false,
        optionsSuccessStatus: 204,
    };
}
async function bootstrap() {
    try {
        const app = await core_1.NestFactory.create(app_module_1.AppModule);
        app.enableCors(buildCorsOptions());
        app.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (!urlPath.startsWith('/crediApi') &&
                urlPath !== '/' &&
                urlPath !== '/health') {
                req.url =
                    '/crediApi' + (req.url.startsWith('/') ? req.url : '/' + req.url);
            }
            next();
        });
        app.enableShutdownHooks();
        const port = process.env.PORT || 8080;
        await app.listen(port, '0.0.0.0');
        console.log(`🚀 Aplicación arrancada correctamente en el puerto ${port}`);
    }
    catch (error) {
        console.error('🔥 ERROR FATAL AL ARRANCAR NESTJS:', error);
        process.exit(1);
    }
}
if (process.env.NODE_ENV !== 'test') {
    void bootstrap();
}
//# sourceMappingURL=main.js.map