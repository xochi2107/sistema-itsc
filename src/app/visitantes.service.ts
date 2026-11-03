
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';
export interface Visitante {
  id_visitante?: number;
  nombre: string;
  apellidos: string;
  departamento_visitar: string;
  persona_visitar: string;
  asunto: string;
  telefono?: string;
  institucion_procedencia?: string;
  [key: string]: any;
}

@Injectable({ providedIn: 'root' })
export class VisitantesService {
  constructor(private http: HttpClient) {}

  registrarVisitante(datos: Partial<Visitante>): Observable<any> {
    return this.http.post(`${obtenerApiUrl()}/visitantes`, datos, {
      withCredentials: true
    });
  }

  obtenerVisitantes(): Observable<Visitante[]> {
    return this.http.get<Visitante[]>(`${obtenerApiUrl()}/administracion/visitantes`, {
      withCredentials: true
    });
  }

  actualizarVisitante(id: number, datos: Partial<Visitante>): Observable<any> {
    return this.http.put(`${obtenerApiUrl()}/administracion/visitantes/${id}`, datos, {
      withCredentials: true
    });
  }

  buscarVisitantes(busqueda: string): Observable<Visitante[]> {
    return this.http.get<Visitante[]>(`${obtenerApiUrl()}/visitantes/buscar`, {
      params: { busqueda },
      withCredentials: true
    });
  }
}
