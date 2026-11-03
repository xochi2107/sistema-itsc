
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';
export interface Docente {
  id_docente?: number;
  numero_empleado: string;
  nombre: string;
  apellidos: string;
  departamento?: string;
  correo?: string;
  telefono?: string;
  estado?: number;
  [key: string]: any;
}

@Injectable({ providedIn: 'root' })
export class DocentesService {
  constructor(private http: HttpClient) {}

  buscarDocentes(busqueda: string): Observable<Docente[]> {
    const params = new HttpParams().set('busqueda', busqueda);

    return this.http.get<Docente[]>(`${obtenerApiUrl()}/docentes/buscar`, {
      params,
      withCredentials: true
    });
  }

  registrarDocente(datos: Partial<Docente>): Observable<any> {
    return this.http.post(`${obtenerApiUrl()}/docentes`, datos, {
      withCredentials: true
    });
  }

  obtenerDocentes(): Observable<Docente[]> {
    return this.http.get<Docente[]>(`${obtenerApiUrl()}/administracion/docentes`, {
      withCredentials: true
    });
  }

  actualizarDocente(id: number, datos: Partial<Docente>): Observable<any> {
    return this.http.put(`${obtenerApiUrl()}/administracion/docentes/${id}`, datos, {
      withCredentials: true
    });
  }
}
