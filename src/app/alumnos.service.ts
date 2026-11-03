
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';

export interface Carrera {
  id_carrera: number;
  nombre: string;
  clave: string;
}

export interface Alumno {
  id_alumno: number;
  numero_control: string;
  nombre: string;
  apellidos: string;
  id_carrera?: number | null;
  carrera_nombre?: string;
  clave_carrera?: string;
  semestre?: number | null;
  edad?: number | null;
  grupo?: string;
  correo?: string;
  telefono?: string;
  tutor_nombre?: string;
  tutor_telefono?: string;
  tutor_correo?: string;
  tutor_notificaciones?: number;
  estado?: number;
  [key: string]: any;
}

export interface NuevoAlumno {
  numero_control: string;
  nombre: string;
  apellidos: string;
  id_carrera: number | null;
  semestre?: number | null;
  edad?: number | null;
  grupo?: string;
  correo?: string;
  telefono?: string;
  tutor_nombre?: string;
  tutor_telefono?: string;
  tutor_notificaciones?: number;
}

@Injectable({ providedIn: 'root' })
export class AlumnosService {
  constructor(private http: HttpClient) {}

  obtenerCarreras(): Observable<Carrera[]> {
    return this.http.get<Carrera[]>(`${obtenerApiUrl()}/carreras`, {
      withCredentials: true
    });
  }

  registrarAlumno(datos: NuevoAlumno & { tutor_correo?: string }): Observable<any> {
    return this.http.post(`${obtenerApiUrl()}/administracion/alumnos`, datos, {
      withCredentials: true
    });
  }

  buscarAlumno(numeroControl: string): Observable<Alumno> {
    return this.http.get<Alumno>(
      `${obtenerApiUrl()}/alumnos/${encodeURIComponent(numeroControl)}`,
      { withCredentials: true }
    );
  }

  obtenerAlumnos(): Observable<Alumno[]> {
    return this.http.get<Alumno[]>(`${obtenerApiUrl()}/administracion/alumnos`, {
      withCredentials: true
    });
  }

  actualizarAlumno(id: number, datos: Partial<Alumno>): Observable<any> {
    return this.http.put(`${obtenerApiUrl()}/administracion/alumnos/${id}`, datos, {
      withCredentials: true
    });
  }
}
