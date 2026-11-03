
import {
  ApplicationConfig,
  provideZoneChangeDetection
} from '@angular/core';

import {
  provideRouter
} from '@angular/router';

import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  HttpInterceptorFn
} from '@angular/common/http';

import { routes } from './app.routes';

/**
 * Envía las cookies de sesión en las solicitudes
 * dirigidas al backend del Sistema ITSC.
 */
const credencialesInterceptor: HttpInterceptorFn = (req, next) => {
  const solicitud = req.clone({
    withCredentials: true
  });

  return next(solicitud);
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({
      eventCoalescing: true
    }),

    provideRouter(routes),

    provideHttpClient(
      withFetch(),
      withInterceptors([
        credencialesInterceptor
      ])
    )
  ]
};
