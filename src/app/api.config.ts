export function obtenerApiUrl(): string {
  if (typeof window !== 'undefined') {
    const protocolo = window.location.protocol;
    const hostname = window.location.hostname || 'localhost';

    return `${protocolo}//${hostname}:3000/api`;
  }

  return 'http://localhost:3000/api';
}