import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
export interface ResumenEstadisticas {
  entradasHoy: number;
  salidasHoy: number;
  personasDentro: number;
  movimientosHoy: number;
}
export interface MovimientoPorHora {
  hora: string;
  entradas: number;
  salidas: number;
}
export interface MovimientoPorTipo {
  tipo_persona: string;
  cantidad: number;
}
export interface MovimientoReciente {
  id_movimiento: number;
  tipo_persona: string;
  tipo_movimiento: string;
  fecha_hora: string;
  nombre_completo: string;
  identificador: string | null;
}
export interface DatosEstadisticas {
  resumen: ResumenEstadisticas;
  porHora: MovimientoPorHora[];
  porTipo: MovimientoPorTipo[];
  recientes: MovimientoReciente[];
}
@Injectable({
  providedIn: 'root'
})
export class EstadisticasService {
  private readonly apiUrl =
    'http://localhost:3000/api/estadisticas/accesos';
  constructor(private http: HttpClient) {}
  obtenerEstadisticas(): Observable<DatosEstadisticas> {
    return this.http.get<DatosEstadisticas>(this.apiUrl);
  }
}
