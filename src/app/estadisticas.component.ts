import {
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription, timer } from 'rxjs';
import {
  catchError,
  switchMap
} from 'rxjs/operators';
import { of } from 'rxjs';
import {
  EstadisticasService,
  DatosEstadisticas,
  MovimientoPorHora,
  MovimientoPorTipo
} from './estadisticas.service';
@Component({
  selector: 'app-estadisticas',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './estadisticas.component.html',
  styleUrl: './estadisticas.component.css'
})
export class EstadisticasComponent
  implements OnInit, OnDestroy {
  datos: DatosEstadisticas = {
    resumen: {
      entradasHoy: 0,
      salidasHoy: 0,
      personasDentro: 0,
      movimientosHoy: 0
    },
    porHora: [],
    porTipo: [],
    recientes: []
  };
  cargando = true;
  error = '';
  ultimaActualizacion = '';
  private suscripcion?: Subscription;
  constructor(
    private estadisticasService: EstadisticasService
  ) {}
  ngOnInit(): void {
    // Primera consulta inmediata y actualización cada 30 segundos.
    this.suscripcion = timer(0, 30000)
      .pipe(
        switchMap(() =>
          this.estadisticasService.obtenerEstadisticas().pipe(
            catchError(error => {
              console.error(
                'Error al cargar estadísticas:',
                error
              );
              this.error =
                'No se pudieron actualizar las estadísticas. Verifica que el servidor esté activo.';
              this.cargando = false;
              return of(null);
            })
          )
        )
      )
      .subscribe(resultado => {
        if (!resultado) return;
        this.datos = resultado;
        this.error = '';
        this.cargando = false;
        this.ultimaActualizacion =
          new Date().toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          });
      });
  }
  ngOnDestroy(): void {
    this.suscripcion?.unsubscribe();
  }
  actualizarAhora(): void {
    this.cargando = true;
    this.estadisticasService
      .obtenerEstadisticas()
      .subscribe({
        next: datos => {
          this.datos = datos;
          this.error = '';
          this.cargando = false;
          this.ultimaActualizacion =
            new Date().toLocaleTimeString('es-MX');
        },
        error: error => {
          console.error(error);
          this.error =
            'No se pudieron actualizar las estadísticas.';
          this.cargando = false;
        }
      });
  }
  porcentajeHora(
    movimiento: MovimientoPorHora,
    tipo: 'entradas' | 'salidas'
  ): number {
    const maximo = Math.max(
      1,
      ...this.datos.porHora.map(h =>
        Math.max(h.entradas, h.salidas)
      )
    );
    return (movimiento[tipo] / maximo) * 100;
  }
  porcentajeTipo(
    movimiento: MovimientoPorTipo
  ): number {
    const maximo = Math.max(
      1,
      ...this.datos.porTipo.map(item => item.cantidad)
    );
    return (movimiento.cantidad / maximo) * 100;
  }
  nombreTipo(tipo: string): string {
    const nombres: Record<string, string> = {
      ESTUDIANTE: 'Estudiantes',
      DOCENTE: 'Docentes',
      ADMINISTRATIVO: 'Administrativos',
      VISITANTE: 'Visitantes'
    };
    return nombres[tipo] || tipo;
  }
  nombreMovimiento(tipo: string): string {
    return tipo === 'ENTRADA' ? 'Entrada' : 'Salida';
  }
  formatearFecha(fecha: string): string {
    if (!fecha) return '';
    const coincidencia = fecha.match(
      /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/
    );
    if (coincidencia) {
      const [, anio, mes, dia, hora, minuto, segundo] =
        coincidencia;
      const fechaLocal = new Date(
        Number(anio),
        Number(mes) - 1,
        Number(dia),
        Number(hora),
        Number(minuto),
        Number(segundo || 0)
      );
      return fechaLocal.toLocaleString('es-MX', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
    }
    return fecha;
  }
}
