
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';

export interface Administrativo {
  id_administrativo?: number;
  numero_empleado: string;
  nombre: string;
  apellidos: string;
  departamento?: string;
  puesto?: string;
  correo?: string;
  telefono?: string;
  estado?: number;
  [key: string]: any;
}

@Injectable({ providedIn: 'root' })
export class AdministrativosService {
  constructor(private http: HttpClient) {}

  buscarAdministrativos(busqueda: string): Observable<Administrativo[]> {
    const params = new HttpParams().set('busqueda', busqueda.trim());

    return this.http.get<Administrativo[]>(`${obtenerApiUrl()}/administrativos/buscar`, {
      params,
      withCredentials: true
    });
  }

  registrarAdministrativo(datos: Partial<Administrativo>): Observable<any> {
    return this.http.post(`${obtenerApiUrl()}/administrativos`, datos, {
      withCredentials: true
    });
  }

  obtenerAdministrativos(): Observable<Administrativo[]> {
    return this.http.get<Administrativo[]>(
      `${obtenerApiUrl()}/administracion/administrativos`,
      { withCredentials: true }
    );
  }

  actualizarAdministrativo(id: number, datos: Partial<Administrativo>): Observable<any> {
    return this.http.put(
      `${obtenerApiUrl()}/administracion/administrativos/${id}`,
      datos,
      { withCredentials: true }
    );
  }
}
