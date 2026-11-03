import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
export interface MovimientoHistorial {
  id_movimiento: number;
  tipo_persona: 'ESTUDIANTE' | 'DOCENTE' | 'ADMINISTRATIVO' | 'VISITANTE';
  id_persona: number;
  tipo_movimiento: 'ENTRADA' | 'SALIDA';
  fecha_hora: string;
  nombre_completo: string;
  identificador: string | number | null;
}
export interface FiltrosHistorial {
  fecha_inicio?: string;
  fecha_fin?: string;
  tipo_persona?: string;
  tipo_movimiento?: string;
  busqueda?: string;
}
@Injectable({
  providedIn: 'root'
})
export class HistorialMovimientosService {
  private readonly apiUrl =
    'http://localhost:3000/api/movimientos/historial';
  constructor(private http: HttpClient) {}
  obtenerHistorial(
    filtros: FiltrosHistorial
  ): Observable<MovimientoHistorial[]> {
    let parametros = new HttpParams();
    if (filtros.fecha_inicio) {
      parametros = parametros.set(
        'fecha_inicio',
        filtros.fecha_inicio
      );
    }
    if (filtros.fecha_fin) {
      parametros = parametros.set(
        'fecha_fin',
        filtros.fecha_fin
      );
    }
    if (filtros.tipo_persona) {
      parametros = parametros.set(
        'tipo_persona',
        filtros.tipo_persona
      );
    }
    if (filtros.tipo_movimiento) {
      parametros = parametros.set(
        'tipo_movimiento',
        filtros.tipo_movimiento
      );
    }
    if (filtros.busqueda?.trim()) {
      parametros = parametros.set(
        'busqueda',
        filtros.busqueda.trim()
      );
    }
    return this.http.get<MovimientoHistorial[]>(
      this.apiUrl,
      { params: parametros }
    );
  }
}