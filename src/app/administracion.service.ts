import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
// =====================================================
// ESTUDIANTE
// =====================================================
export interface AlumnoAdministracion {
  id_alumno: number;
  numero_control: string;
  nombre: string;
  apellidos: string;
  id_carrera: number | null;
  carrera?: string;
  clave_carrera?: string;
  semestre: number | null;
  edad: number | null;
  grupo: string | null;
  correo: string | null;
  telefono: string | null;
  estado: number;
  tutor_nombre: string | null;
  tutor_telefono: string | null;
  tutor_notificaciones: number;
}
// =====================================================
// DOCENTE
// =====================================================
export interface DocenteAdministracion {
  id_docente: number;
  numero_empleado: string | null;
  nombre: string;
  apellidos: string;
  departamento: string | null;
  correo: string | null;
  telefono: string | null;
  estado: number;
}
// =====================================================
// ADMINISTRATIVO
// =====================================================
export interface AdministrativoAdministracion {
  id_administrativo: number;
  numero_empleado: string | null;
  nombre: string;
  apellidos: string;
  departamento: string | null;
  puesto: string | null;
  correo: string | null;
  telefono: string | null;
  estado: number;
}
// =====================================================
// VISITANTE
// =====================================================
export interface VisitanteAdministracion {
  id_visitante: number;
  nombre: string;
  apellidos: string;
  departamento_visitar: string | null;
  persona_visitar: string | null;
  asunto: string | null;
  telefono: string | null;
  institucion_procedencia: string | null;
}
// =====================================================
// SERVICIO
// =====================================================
@Injectable({
  providedIn: 'root'
})
export class AdministracionService {
  private apiUrl =
    'http://localhost:3000/api/administracion';
  constructor(
    private http: HttpClient
  ) {}
  // ===================================================
  // ESTUDIANTES
  // ===================================================
  obtenerAlumnos(): Observable<AlumnoAdministracion[]> {
    return this.http.get<AlumnoAdministracion[]>(
      `${this.apiUrl}/alumnos`
    );
  }
  actualizarAlumno(
    id: number,
    alumno: Partial<AlumnoAdministracion>
  ): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/alumnos/${id}`,
      alumno
    );
  }
  // ===================================================
  // DOCENTES
  // ===================================================
  obtenerDocentes(): Observable<DocenteAdministracion[]> {
    return this.http.get<DocenteAdministracion[]>(
      `${this.apiUrl}/docentes`
    );
  }
  actualizarDocente(
    id: number,
    docente: Partial<DocenteAdministracion>
  ): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/docentes/${id}`,
      docente
    );
  }
  // ===================================================
  // ADMINISTRATIVOS
  // ===================================================
  obtenerAdministrativos(): Observable<AdministrativoAdministracion[]> {
    return this.http.get<AdministrativoAdministracion[]>(
      `${this.apiUrl}/administrativos`
    );
  }
  actualizarAdministrativo(
    id: number,
    administrativo: Partial<AdministrativoAdministracion>
  ): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/administrativos/${id}`,
      administrativo
    );
  }
  // ===================================================
  // VISITANTES
  // ===================================================
  obtenerVisitantes(): Observable<VisitanteAdministracion[]> {
    return this.http.get<VisitanteAdministracion[]>(
      `${this.apiUrl}/visitantes`
    );
  }
  actualizarVisitante(
    id: number,
    visitante: Partial<VisitanteAdministracion>
  ): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/visitantes/${id}`,
      visitante
    );
  }
}