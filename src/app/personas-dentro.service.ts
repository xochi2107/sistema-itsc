
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { obtenerApiUrl } from './api.config';

export interface PersonaDentro {
  id_movimiento: number;
  tipo_persona: 'ESTUDIANTE' | 'DOCENTE' | 'ADMINISTRATIVO' | 'VISITANTE';
  id_persona: number;
  tipo_movimiento: 'ENTRADA' | 'SALIDA';
  fecha_hora: string;
  nombre: string;
}

@Injectable({ providedIn: 'root' })
export class PersonasDentroService {
  constructor(private http: HttpClient) {}

  obtenerPersonasDentro(): Observable<PersonaDentro[]> {
    return this.http.get<PersonaDentro[]>(`${obtenerApiUrl()}/personas-dentro`, {
      withCredentials: true
    });
  }
}
