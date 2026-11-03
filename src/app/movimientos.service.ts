
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';

export interface NuevoMovimiento {
  tipo_persona: 'ESTUDIANTE' | 'DOCENTE' | 'ADMINISTRATIVO' | 'VISITANTE';
  id_persona: number;
  tipo_movimiento: 'ENTRADA' | 'SALIDA';
}

@Injectable({ providedIn: 'root' })
export class MovimientosService {
  constructor(private http: HttpClient) {}

  registrarMovimiento(datos: NuevoMovimiento): Observable<any> {
    return this.http.post(`${obtenerApiUrl()}/movimientos`, datos, {
      withCredentials: true
    });
  }
}
