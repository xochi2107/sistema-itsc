import { HttpClient } from '@angular/common/http';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { obtenerApiUrl } from './api.config';
import { QrScannerComponent } from './qr-scanner.component';
import { QrManagerComponent } from './qr-manager.component';
import { ImportacionExcelComponent } from './importacion-excel.component';
import { Inject, OnDestroy, PLATFORM_ID, Component } from '@angular/core';
 import { FormsModule } from '@angular/forms';
 import { Observable } from 'rxjs';
 import {
   AlumnosService,
   Alumno,
   Carrera,
   NuevoAlumno
 } from './alumnos.service';
 import { MovimientosService } from './movimientos.service';
 import { DocentesService, Docente } from './docentes.service';
 import {
   AdministrativosService,
   Administrativo
 } from './administrativos.service';
 import {
   VisitantesService,
   Visitante
 } from './visitantes.service';
 import {
   PersonasDentroService,
   PersonaDentro
 } from './personas-dentro.service';
 type SeccionAdministracion =
   | 'ESTUDIANTES'
   | 'DOCENTES'
   | 'ADMINISTRATIVOS'
   | 'VISITANTES'
   | 'IMPORTAR';
 type TipoEdicion = Exclude<SeccionAdministracion, 'IMPORTAR'> | '';
 interface EstadisticasAcceso {
  resumen: {
    entradasHoy: number;
    salidasHoy: number;
    personasDentro: number;
    movimientosHoy: number;
  };
  porHora: Array<{ hora: string; entradas: number; salidas: number }>;
  porTipo: Array<{ tipo_persona: string; cantidad: number }>;
  recientes: Array<{
    id_movimiento: number;
    tipo_persona: string;
    tipo_movimiento: string;
    fecha_hora: string;
    nombre_completo: string;
    identificador: string;
  }>;
}
 interface MovimientoReporte {
  id_movimiento: number;
  tipo_persona: string;
  tipo_movimiento: string;
  fecha_hora: string;
  nombre_completo: string;
  identificador: string | null;
  carrera: string | null;
  semestre: number | null;
  grupo: string | null;
}
interface RegistroAuditoria {
  id_auditoria?: number;
  id_usuario?: number | null;
  usuario?: string | null;
  rol?: string | null;
  accion?: string | null;
  modulo?: string | null;
  descripcion?: string | null;
  registro_id?: number | string | null;
  metodo_http?: string | null;
  ruta?: string | null;
  resultado?: string | null;
  direccion_ip?: string | null;
  navegador?: string | null;
  fecha_hora?: string | Date | null;
  created_at?: string | Date | null;
}
 @Component({
   selector: 'app-root',
   standalone: true,
   imports: [CommonModule, FormsModule, QrScannerComponent, QrManagerComponent, ImportacionExcelComponent],
   templateUrl: './app.html',
   styleUrl: './app.css'
 })
 export class App implements OnDestroy {
  // AUTENTICACIÓN DEL SISTEMA ITSC
 readonly API_URL: string = obtenerApiUrl();
  autenticado = false;
  verificandoSesion = true;
  iniciandoSesion = false;
  mensajeLogin = '';
  mostrarPassword = false;
  credenciales = { usuario: '', password: '' };
  usuarioActual: { id_usuario: number; nombre: string; apellidos: string; correo: string; usuario: string; rol: 'ADMINISTRADOR' | 'RECEPCION' | 'CONSULTA' } | null = null;
  get esAdministrador(): boolean { return this.usuarioActual?.rol === 'ADMINISTRADOR'; }
  get esRecepcion(): boolean { return this.usuarioActual?.rol === 'RECEPCION'; }
  get esConsulta(): boolean { return this.usuarioActual?.rol === 'CONSULTA'; }
  get puedeRegistrarMovimientos(): boolean { return this.esAdministrador || this.esRecepcion; }
  verificarSesion(): void {
    this.http.get<any>(`${this.API_URL}/auth/me`, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.autenticado = respuesta?.autenticado === true && !!respuesta?.usuario;
        this.usuarioActual = this.autenticado ? respuesta.usuario : null;
        this.verificandoSesion = false;
        if (this.autenticado) this.cargarPersonasDentro();
      },
      error: () => {
        this.autenticado = false;
        this.usuarioActual = null;
        this.verificandoSesion = false;
      }
    });
  }
  iniciarSesion(): void {
    if (this.iniciandoSesion) return;
    const usuario = this.credenciales.usuario.trim();
    const password = this.credenciales.password;
    if (!usuario || !password) { this.mensajeLogin = 'Escribe tu usuario y contraseña.'; return; }
    this.iniciandoSesion = true;
    this.mensajeLogin = '';
    this.http.post<any>(`${this.API_URL}/auth/login`, { usuario, password }, { withCredentials: true }).subscribe({
      next: respuesta => {
        this.usuarioActual = respuesta?.usuario ?? null;
        this.autenticado = !!this.usuarioActual;
        this.iniciandoSesion = false;
        this.credenciales.password = '';
        if (!this.autenticado) { this.mensajeLogin = 'El servidor no devolvió los datos de la sesión.'; return; }
        this.tipoSeleccionado = '';
        this.vistaActual = 'INICIO';
        this.cargarPersonasDentro();
      },
      error: error => {
        this.iniciandoSesion = false;
        this.mensajeLogin = error?.error?.mensaje || (error?.status === 0
          ? 'No hay conexión con el servidor. Comprueba que el backend esté activo en el puerto 3000.'
          : 'No se pudo iniciar sesión. Verifica el usuario y la contraseña.');
      }
    });
  }
  // =====================================================
// MÓDULO DE CREDENCIALES QR
// =====================================================

abrirCredenciales(): void {
  this.vistaActual = 'CREDENCIALES';
}
  cerrarSesion(): void {
    this.http.post<any>(`${this.API_URL}/auth/logout`, {}, { withCredentials: true }).subscribe({
      next: () => this.limpiarSesionLocal(),
      error: () => this.limpiarSesionLocal()
    });
  }
  private limpiarSesionLocal(): void {
    this.autenticado = false;
    this.usuarioActual = null;
    this.credenciales = { usuario: '', password: '' };
    this.mensajeLogin = '';
    this.tipoSeleccionado = '';
    this.vistaActual = 'INICIO';
    this.registrosAuditoria = [];
    this.errorAuditoria = '';
    this.mostrarAdministracion = false;
    this.detenerActualizacionEstadisticas();
    this.limpiarDatos();
  }
   menuPlegado = false;
   vistaActual: 'INICIO' | 'ESTADISTICAS' | 'REPORTES' | 'DENTRO' | 'ADMINISTRACION'  | 'CREDENCIALES'| 'AUDITORIA' = 'INICIO';
   alternarMenu(): void {
    this.menuPlegado = !this.menuPlegado;
  }
   // =========================================================
   // ESTADÍSTICAS DEL PANEL PRINCIPAL
  estadisticas: EstadisticasAcceso = {
    resumen: { entradasHoy: 0, salidasHoy: 0, personasDentro: 0, movimientosHoy: 0 },
    porHora: Array.from({ length: 24 }, (_, hora) => ({
      hora: `${String(hora).padStart(2, '0')}:00`, entradas: 0, salidas: 0
    })),
    porTipo: [],
    recientes: []
  };
  cargandoEstadisticas = false;
  errorEstadisticas = '';
  ultimaActualizacionEstadisticas: Date | null = null;
  private temporizadorEstadisticas: ReturnType<typeof setInterval> | null = null;
   // CONSULTAS Y REPORTES
  periodoReporte: 'DIA' | 'MES' | 'SEMESTRE' | 'RANGO' = 'DIA';
  fechaReporte = this.fechaLocalISO();
  fechaInicioReporte = this.fechaLocalISO();
  fechaFinReporte = this.fechaLocalISO();
  mesReporte = this.fechaLocalISO().slice(0, 7);
  semestreReporte = '1';
  anioSemestreReporte = new Date().getFullYear();
  tipoPersonaReporte = 'TODOS';
  tipoMovimientoReporte = 'TODOS';
  carreraReporte = 'TODAS';
  busquedaReporte = '';
  semestreAlumnoReporte = 'TODOS';
  horaDesdeReporte = '';
  horaHastaReporte = '';
  cargandoReporte = false;
  errorReporte = '';
  reporteConsultado = false;
  movimientosReporte: MovimientoReporte[] = [];
  totalReporte = 0;
  entradasReporte = 0;
  salidasReporte = 0;
   private fechaLocalISO(fecha = new Date()): string {
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, '0');
    const day = String(fecha.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
   abrirReportes(): void {
    this.vistaActual = 'REPORTES';
    this.tipoSeleccionado = '';
    this.mostrarAdministracion = false;
    this.cancelarEdicion();
    this.detenerActualizacionEstadisticas();
    this.consultarReportes();
  }
   limpiarFiltrosReporte(): void {
    this.periodoReporte = 'DIA';
    this.fechaReporte = this.fechaLocalISO();
    this.fechaInicioReporte = this.fechaLocalISO();
    this.fechaFinReporte = this.fechaLocalISO();
    this.mesReporte = this.fechaLocalISO().slice(0, 7);
    this.semestreReporte = '1';
    this.anioSemestreReporte = new Date().getFullYear();
    this.tipoPersonaReporte = 'TODOS';
    this.tipoMovimientoReporte = 'TODOS';
    this.carreraReporte = 'TODAS';
    this.busquedaReporte = '';
    this.semestreAlumnoReporte = 'TODOS';
    this.horaDesdeReporte = '';
    this.horaHastaReporte = '';
    this.consultarReportes();
  }
  consultarReportes(): void {
  this.cargandoReporte = true;
  this.errorReporte = '';
  let params: any = {
    periodo: this.periodoReporte,
    tipo_persona: this.tipoPersonaReporte,
    tipo_movimiento: this.tipoMovimientoReporte,
    carrera: this.carreraReporte,
    busqueda: this.busquedaReporte?.trim() || '',
    semestre_alumno: this.semestreAlumnoReporte,
    hora_desde: this.horaDesdeReporte,
    hora_hasta: this.horaHastaReporte
  };
  if (this.periodoReporte === 'DIA') {
    if (!this.fechaReporte) {
      this.errorReporte = 'Selecciona una fecha para consultar el reporte.';
      this.cargandoReporte = false;
      return;
    }
    params.fecha = this.fechaReporte;
  }
  if (this.periodoReporte === 'MES') {
    if (!this.mesReporte) {
      this.errorReporte = 'Selecciona el mes que deseas consultar.';
      this.cargandoReporte = false;
      return;
    }
    params.mes = this.mesReporte;
  }
  if (this.periodoReporte === 'SEMESTRE') {
    params.semestre = this.semestreReporte;
    params.anio = this.anioSemestreReporte;
  }
  if (this.periodoReporte === 'RANGO') {
    if (!this.fechaInicioReporte || !this.fechaFinReporte) {
      this.errorReporte = 'Selecciona la fecha inicial y final.';
      this.cargandoReporte = false;
      return;
    }
    params.desde = this.fechaInicioReporte;
    params.hasta = this.fechaFinReporte;
  }
  this.http.get<any>(
    `${this.API_URL}/reportes/movimientos`,
    { params, withCredentials: true }
  ).subscribe({
    next: (respuesta) => {
      this.movimientosReporte = respuesta.registros || [];
      this.totalReporte = Number(respuesta.total) || 0;
      this.entradasReporte = this.movimientosReporte.filter(
        (registro: any) =>
          String(registro.tipo_movimiento).toUpperCase() === 'ENTRADA'
      ).length;
      this.salidasReporte = this.movimientosReporte.filter(
        (registro: any) =>
          String(registro.tipo_movimiento).toUpperCase() === 'SALIDA'
      ).length;
      this.cargandoReporte = false;
    },
    error: (error) => {
      this.errorReporte =
        error.error?.mensaje ||
        'No fue posible consultar los reportes. Verifica la conexión con el servidor.';
      console.error('Error al consultar reportes:', error.error || error);
      this.cargandoReporte = false;
    }
  });
}
   exportarReporteCSV(): void {
    const encabezados = ['ID movimiento', 'Tipo de persona', 'Nombre', 'Matrícula/identificador', 'Carrera', 'Semestre', 'Grupo', 'Movimiento', 'Fecha y hora'];
    const filas = this.movimientosReporte.map(m => [m.id_movimiento, m.tipo_persona, m.nombre_completo, m.identificador || '', m.carrera || '', m.semestre ?? '', m.grupo || '', m.tipo_movimiento, m.fecha_hora]);
    const escapar = (valor: unknown) => `"${String(valor ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [encabezados, ...filas].map(fila => fila.map(escapar).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    const periodoArchivo = String(this.periodoReporte || 'reporte').toLowerCase();
    enlace.download = `reporte-accesos-${periodoArchivo}-${this.fechaLocalISO()}.csv`;
    enlace.click();
    URL.revokeObjectURL(url);
  }
   get maximoPorHora(): number {
    return Math.max(1, ...this.estadisticas.porHora.map(h => Math.max(h.entradas, h.salidas)));
  }
   get maximoPorTipo(): number {
    return Math.max(1, ...this.estadisticas.porTipo.map(t => Number(t.cantidad) || 0));
  }
   etiquetaTipoPersona(tipo: string): string {
    const etiquetas: Record<string, string> = {
      ESTUDIANTE: 'Estudiantes', DOCENTE: 'Docentes',
      ADMINISTRATIVO: 'Administrativos', VISITANTE: 'Visitantes'
    };
    return etiquetas[tipo] || tipo;
  }
   porcentajeBarra(valor: number, maximo: number): number {
    return Math.max(0, Math.min(100, (Number(valor) / maximo) * 100));
  }
   cargarEstadisticas(): void {
    this.cargandoEstadisticas = true;
    this.errorEstadisticas = '';
    this.http.get<EstadisticasAcceso>(`${this.API_URL}/estadisticas/accesos`, { withCredentials: true }).subscribe({
      next: datos => {
        this.estadisticas = {
          resumen: {
            entradasHoy: Number(datos?.resumen?.entradasHoy) || 0,
            salidasHoy: Number(datos?.resumen?.salidasHoy) || 0,
            personasDentro: Number(datos?.resumen?.personasDentro) || 0,
            movimientosHoy: Number(datos?.resumen?.movimientosHoy) || 0
          },
          porHora: Array.isArray(datos?.porHora) ? datos.porHora : [],
          porTipo: Array.isArray(datos?.porTipo) ? datos.porTipo : [],
          recientes: Array.isArray(datos?.recientes) ? datos.recientes : []
        };
        this.ultimaActualizacionEstadisticas = new Date();
        this.cargandoEstadisticas = false;
      },
      error: error => {
        console.error('Error al cargar estadísticas de acceso:', error);
        this.errorEstadisticas = 'No se pudieron cargar las estadísticas. Verifica que el backend esté activo en el puerto 3000.';
        this.cargandoEstadisticas = false;
      }
    });
  }
   ngOnDestroy(): void {
    this.detenerActualizacionEstadisticas();
  }
   // Navegación principal del sistema.
  private detenerActualizacionEstadisticas(): void {
    if (this.temporizadorEstadisticas) {
      clearInterval(this.temporizadorEstadisticas);
      this.temporizadorEstadisticas = null;
    }
  }
   abrirEstadisticas(): void {
    this.vistaActual = 'ESTADISTICAS';
    this.tipoSeleccionado = '';
    this.mostrarAdministracion = false;
    this.cancelarEdicion();
    this.detenerActualizacionEstadisticas();
     if (isPlatformBrowser(this.platformId)) {
      this.cargarEstadisticas();
      this.temporizadorEstadisticas = setInterval(() => this.cargarEstadisticas(), 60000);
    }
  }
   abrirPersonasDentro(): void {
    this.vistaActual = 'DENTRO';
    this.tipoSeleccionado = '';
    this.mostrarAdministracion = false;
    this.cancelarEdicion();
    this.detenerActualizacionEstadisticas();
    this.cargarPersonasDentro();
  }
   // GENERAL
   // =========================================================
   tipoSeleccionado = '';
   // =========================================================
   // ESTUDIANTES: BÚSQUEDA Y REGISTRO MANUAL
   // =========================================================
   numeroControl = '';
   alumno: Alumno | null = null;
   mensaje = '';
   mensajeMovimiento = '';
   mostrarRegistroAlumno = false;
   guardandoAlumno = false;
   mensajeRegistroAlumno = '';
   carrerasDisponibles: Carrera[] = [];
   nuevoAlumno: NuevoAlumno & { tutor_correo: string } =
   this.crearAlumnoVacio();
   private crearAlumnoVacio(): NuevoAlumno & { tutor_correo: string } {
   return {
     numero_control: '',
     nombre: '',
     apellidos: '',
     id_carrera: null,
     semestre: null,
     edad: null,
     grupo: '',
     correo: '',
     telefono: '',
     tutor_nombre: '',
     tutor_telefono: '',
     tutor_correo: '',
     tutor_notificaciones: 0
   };
 }
   abrirRegistroAlumno(): void {
     this.nuevoAlumno = this.crearAlumnoVacio();
     this.mensajeRegistroAlumno = 'Cargando carreras...';
     this.mostrarRegistroAlumno = true;
     this.alumnosService.obtenerCarreras().subscribe({
       next: (carreras: Carrera[]) => {
         console.log('Carreras recibidas desde el servidor:', carreras);
         this.carrerasDisponibles = Array.isArray(carreras)
           ? carreras
           : [];
         if (this.carrerasDisponibles.length > 0) {
           this.mensajeRegistroAlumno = '';
         } else {
           this.mensajeRegistroAlumno =
             'La consulta funcionó, pero no se recibieron carreras.';
         }
       },
       error: error => {
         console.error('Error al cargar las carreras:', error);
         this.carrerasDisponibles = [];
         this.mensajeRegistroAlumno =
           error.status === 0
             ? 'No hay conexión con el servidor. Verifica que esté ejecutándose en el puerto 3000.'
             : `Error al cargar las carreras (HTTP ${error.status}).`;
       }
     });
   }
   cancelarRegistroAlumno(): void {
     this.mostrarRegistroAlumno = false;
     this.guardandoAlumno = false;
     this.mensajeRegistroAlumno = '';
     this.nuevoAlumno = this.crearAlumnoVacio();
   }
   registrarAlumnoManual(): void {
     if (this.guardandoAlumno) {
       return;
     }
     const datos: NuevoAlumno & { tutor_correo: string } = {
   numero_control: this.nuevoAlumno.numero_control.trim(),
   nombre: this.nuevoAlumno.nombre.trim(),
   apellidos: this.nuevoAlumno.apellidos.trim(),
   id_carrera: this.nuevoAlumno.id_carrera,
   semestre: this.nuevoAlumno.semestre,
   edad: this.nuevoAlumno.edad,
   grupo: String(this.nuevoAlumno.grupo ?? '').trim(),
   correo: String(this.nuevoAlumno.correo ?? '').trim(),
   telefono: String(this.nuevoAlumno.telefono ?? '').trim(),
   tutor_nombre: String(this.nuevoAlumno.tutor_nombre ?? '').trim(),
   tutor_telefono: String(this.nuevoAlumno.tutor_telefono ?? '').trim(),
   tutor_correo: String(this.nuevoAlumno.tutor_correo ?? '').trim(),
   tutor_notificaciones:
     Number(this.nuevoAlumno.tutor_notificaciones) === 1 ? 1 : 0
 };
     if (
       !datos.numero_control ||
       !datos.nombre ||
       !datos.apellidos ||
       !datos.id_carrera
     ) {
       this.mensajeRegistroAlumno =
         'Completa el número de control, nombre, apellidos y carrera.';
       return;
     }
     if (
       datos.semestre !== null &&
       datos.semestre !== undefined &&
       (datos.semestre < 1 || datos.semestre > 12)
     ) {
       this.mensajeRegistroAlumno =
         'El semestre debe estar entre 1 y 12.';
       return;
     }
     if (
       datos.edad !== null &&
       datos.edad !== undefined &&
       (datos.edad < 1 || datos.edad > 120)
     ) {
       this.mensajeRegistroAlumno = 'Ingresa una edad válida.';
       return;
     }
     if (datos.tutor_notificaciones === 1) {
   if (!datos.tutor_nombre || !datos.tutor_correo) {
     this.mensajeRegistroAlumno =
       'Para activar las notificaciones, ingresa el nombre y correo electrónico del tutor.';
     return;
   }
   const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
     datos.tutor_correo
   );
   if (!correoValido) {
     this.mensajeRegistroAlumno =
       'Ingresa un correo electrónico válido para el tutor.';
     return;
   }
 }
     this.guardandoAlumno = true;
     this.mensajeRegistroAlumno = 'Registrando estudiante...';
     this.alumnosService.registrarAlumno(datos).subscribe({
       next: respuesta => {
         this.guardandoAlumno = false;
         const numeroRegistrado = datos.numero_control;
         this.mensajeRegistroAlumno =
           respuesta.mensaje ||
           'Estudiante registrado correctamente.';
         this.nuevoAlumno = this.crearAlumnoVacio();
         this.mostrarRegistroAlumno = false;
         this.numeroControl = numeroRegistrado;
         this.recargarRegistrosSiEsNecesario('ESTUDIANTES');
         this.buscarAlumno();
       },
       error: error => {
         console.error('Error al registrar estudiante:', error);
         this.guardandoAlumno = false;
         this.mensajeRegistroAlumno =
           error.error?.mensaje ||
           'No se pudo registrar el estudiante. Verifica la conexión con el servidor.';
       }
     });
   }
   // =========================================================
   // DOCENTES
   // =========================================================
   busquedaDocente = '';
   docentesEncontrados: Docente[] = [];
   docenteSeleccionado: Docente | null = null;
   mensajeBusquedaDocente = '';
   mostrarRegistroDocente = false;
   docente = {
     numero_empleado: '',
     nombre: '',
     apellidos: '',
     correo: '',
     telefono: ''
   };
   mensajeDocente = '';
   docenteRegistrado: Docente | null = null;
   mensajeMovimientoDocente = '';
   // =========================================================
   // ADMINISTRATIVOS
   // =========================================================
   busquedaAdministrativo = '';
   administrativosEncontrados: Administrativo[] = [];
   administrativoSeleccionado: Administrativo | null = null;
   mostrarRegistroAdministrativo = false;
   administrativo = {
     numero_empleado: '',
     nombre: '',
     apellidos: '',
     departamento: '',
     puesto: '',
     correo: '',
     telefono: ''
   };
   mensajeBusquedaAdministrativo = '';
   mensajeAdministrativo = '';
   administrativoRegistrado: Administrativo | null = null;
   mensajeMovimientoAdministrativo = '';
   // =========================================================
   // VISITANTES
   // =========================================================
   visitante = {
     nombre: '',
     apellidos: '',
     departamento_visitar: '',
     persona_visitar: '',
     asunto: '',
     telefono: '',
     institucion_procedencia: ''
   };
   mensajeVisitante = '';
   visitanteRegistrado: Visitante | null = null;
   mensajeMovimientoVisitante = '';
busquedaVisitante = '';
mensajeBusquedaVisitante = '';
visitantesEncontrados: Visitante[] = [];
   // =========================================================
   // PERSONAS DENTRO DEL ITSC
   // =========================================================
   personasDentro: PersonaDentro[] = [];
   cargandoPersonasDentro = false;
   mensajePersonasDentro = '';
   // =========================================================
   // ADMINISTRACIÓN DE REGISTROS
   // =========================================================
   mostrarAdministracion = false;
   seccionAdministracion: SeccionAdministracion = 'ESTUDIANTES';
   busquedaAdministracion = '';
   mensajeAdministracion = '';
   cargandoRegistrosAdministracion = false;
   alumnosAdministracion: Alumno[] = [];
   docentesAdministracion: Docente[] = [];
   administrativosAdministracion: Administrativo[] = [];
   visitantesAdministracion: Visitante[] = [];
   // =========================================================
   // EDICIÓN DE REGISTROS
   // =========================================================
   mostrarFormularioEdicion = false;
   tipoRegistroEditando: TipoEdicion = '';
   idRegistroEditando: number | null = null;
   formularioEdicion: Record<string, any> = {};
   mensajeEdicion = '';
   guardandoEdicion = false;
   // =========================================================
   // HISTORIAL DE AUDITORÍA (SOLO ADMINISTRADOR)
   // =========================================================
   
   constructor(
     @Inject(PLATFORM_ID) private platformId: object,
     private http: HttpClient,
     private alumnosService: AlumnosService,
     private movimientosService: MovimientosService,
     private docentesService: DocentesService,
     private administrativosService: AdministrativosService,
     private visitantesService: VisitantesService,
     private personasDentroService: PersonasDentroService
     ) {
    // Verificar sesión antes de mostrar cualquier módulo protegido.
    if (isPlatformBrowser(this.platformId)) this.verificarSesion();
    else this.verificandoSesion = false;
  }
   // =========================================================
   // DASHBOARD: PERSONAS DENTRO
   // =========================================================
   get totalPersonasDentro(): number {
     return this.personasDentro.length;
   }
   get estudiantesDentro(): number {
     return this.personasDentro.filter(
       persona => persona.tipo_persona === 'ESTUDIANTE'
     ).length;
   }
   get docentesDentro(): number {
     return this.personasDentro.filter(
       persona => persona.tipo_persona === 'DOCENTE'
     ).length;
   }
   get administrativosDentro(): number {
     return this.personasDentro.filter(
       persona => persona.tipo_persona === 'ADMINISTRATIVO'
     ).length;
   }
   get visitantesDentro(): number {
     return this.personasDentro.filter(
       persona => persona.tipo_persona === 'VISITANTE'
     ).length;
   }
   // =========================================================
   // FILTROS DE ADMINISTRACIÓN
   // =========================================================
   private normalizarTexto(valor: unknown): string {
     return String(valor ?? '')
       .normalize('NFD')
       .replace(/[\u0300-\u036f]/g, '')
       .toLowerCase()
       .trim();
   }
   private coincideBusqueda(
     valores: unknown[],
     busqueda: string
   ): boolean {
     const texto = this.normalizarTexto(busqueda);
     if (!texto) {
       return true;
     }
     return valores.some(valor =>
       this.normalizarTexto(valor).includes(texto)
     );
   }
   get alumnosFiltrados(): Alumno[] {
     return this.alumnosAdministracion.filter(alumno =>
       this.coincideBusqueda([
         alumno.id_alumno,
         alumno.numero_control,
         alumno.nombre,
         alumno.apellidos,
         (alumno as any).carrera_nombre,
 (alumno as any).clave_carrera,
         alumno.clave_carrera,
         alumno.semestre,
         alumno.edad,
         alumno.grupo,
         alumno.correo,
         alumno.telefono,
         alumno.tutor_nombre,
         alumno.tutor_telefono,
         (alumno as any).tutor_correo,
         alumno.tutor_notificaciones ? 'notificaciones activadas' : 'notificaciones desactivadas',
         alumno.estado
       ], this.busquedaAdministracion)
     );
   }
   get docentesFiltrados(): Docente[] {
     return this.docentesAdministracion.filter(docente =>
       this.coincideBusqueda([
         docente.id_docente,
         docente.numero_empleado,
         docente.nombre,
         docente.apellidos,
         docente.departamento,
         docente.correo,
         docente.telefono,
         docente.estado
       ], this.busquedaAdministracion)
     );
   }
   get administrativosFiltrados(): Administrativo[] {
     return this.administrativosAdministracion.filter(administrativo =>
       this.coincideBusqueda([
         administrativo.id_administrativo,
         administrativo.numero_empleado,
         administrativo.nombre,
         administrativo.apellidos,
         administrativo.departamento,
         administrativo.puesto,
         administrativo.correo,
         administrativo.telefono,
         administrativo.estado
       ], this.busquedaAdministracion)
     );
   }
   get visitantesFiltrados(): Visitante[] {
     return this.visitantesAdministracion.filter(visitante =>
       this.coincideBusqueda([
         visitante.id_visitante,
         visitante.nombre,
         visitante.apellidos,
         visitante.departamento_visitar,
         visitante.persona_visitar,
         visitante.asunto,
         visitante.telefono,
         visitante.institucion_procedencia
       ], this.busquedaAdministracion)
     );
   }
   get totalRegistrosAdministracion(): number {
     switch (this.seccionAdministracion) {
       case 'ESTUDIANTES':
         return this.alumnosFiltrados.length;
       case 'DOCENTES':
         return this.docentesFiltrados.length;
       case 'ADMINISTRATIVOS':
         return this.administrativosFiltrados.length;
       case 'VISITANTES':
         return this.visitantesFiltrados.length;
       default:
         return 0;
     }
   }
   // =========================================================
   // INICIO
   // =========================================================
   seleccionarTipo(tipo: string): void {
     this.vistaActual = 'INICIO';
    this.detenerActualizacionEstadisticas();
    this.tipoSeleccionado = tipo;
     this.mostrarAdministracion = false;
     this.cancelarEdicion();
     this.limpiarDatos();
     this.cargarPersonasDentro();
   }
   volverInicio(): void {
     this.vistaActual = 'INICIO';
    this.detenerActualizacionEstadisticas();
    this.tipoSeleccionado = '';
     this.mostrarAdministracion = false;
     this.cancelarEdicion();
     this.limpiarDatos();
     this.cargarPersonasDentro();
   }
   limpiarDatos(): void {
     this.numeroControl = '';
     this.alumno = null;
     this.mensaje = '';
     this.mensajeMovimiento = '';
     this.mostrarRegistroAlumno = false;
     this.guardandoAlumno = false;
     this.mensajeRegistroAlumno = '';
     this.nuevoAlumno = this.crearAlumnoVacio();
     this.busquedaDocente = '';
     this.docentesEncontrados = [];
     this.docenteSeleccionado = null;
     this.mensajeBusquedaDocente = '';
     this.mostrarRegistroDocente = false;
     this.docenteRegistrado = null;
     this.mensajeDocente = '';
     this.mensajeMovimientoDocente = '';
     this.docente = {
       numero_empleado: '',
       nombre: '',
       apellidos: '',
       correo: '',
       telefono: ''
     };
     this.busquedaAdministrativo = '';
     this.administrativosEncontrados = [];
     this.administrativoSeleccionado = null;
     this.mostrarRegistroAdministrativo = false;
     this.administrativoRegistrado = null;
     this.mensajeBusquedaAdministrativo = '';
     this.mensajeAdministrativo = '';
     this.mensajeMovimientoAdministrativo = '';
     this.administrativo = {
       numero_empleado: '',
       nombre: '',
       apellidos: '',
       departamento: '',
       puesto: '',
       correo: '',
       telefono: ''
     };
     this.visitante = {
       nombre: '',
       apellidos: '',
       departamento_visitar: '',
       persona_visitar: '',
       asunto: '',
       telefono: '',
       institucion_procedencia: ''
     };
     this.visitanteRegistrado = null;
     this.mensajeVisitante = '';
     this.mensajeMovimientoVisitante = '';
   }
   // =========================================================
   // ESTUDIANTES: BÚSQUEDA
   // =========================================================
   buscarAlumno(): void {
  const numero = this.numeroControl.trim();
  if (!numero) {
    this.mensaje =
      'Escanea una credencial o ingresa un número de control.';
    this.alumno = null;
    this.alumnoQR = null;
    this.mensajeMovimiento = '';
    return;
  }
  this.mensaje = 'Identificando estudiante...';
  this.mensajeMovimiento = '';
  this.alumno = null;
  this.alumnoQR = null;
  this.mensajeQR = '';
  this.alumnosService.buscarAlumno(numero).subscribe({
    next: alumno => {
      this.alumno = alumno;
      this.numeroControl = alumno.numero_control || numero;
      this.mensaje = '';
    },
    error: error => {
      this.alumno = null;
      if (error.status === 404) {
        this.mensaje =
          'No se encontró ningún alumno con ese número de control.';
      } else {
        this.mensaje =
          'Ocurrió un error al consultar el alumno.';
        console.error(error);
      }
    }
  });
}
   procesarCodigoBarras(): void {
     if (this.numeroControl.trim()) {
       this.buscarAlumno();
     }
   }
   private mensajeResultadoMovimiento(respuesta: any): string {
     const mensajeBase = String(respuesta?.mensaje || 'Movimiento registrado.');
     const notificacion = respuesta?.notificacion;
     // Solo los movimientos de estudiantes pueden generar correo al tutor.
     if (!notificacion) return mensajeBase;
     if (notificacion.enviada === true) {
       return `${mensajeBase}. Correo de notificación enviado al tutor.`;
     }
     switch (notificacion.motivo) {
       case 'GMAIL_NO_CONFIGURADO':
         return `${mensajeBase}. No se envió el correo: falta configurar Gmail en backend/.env.`;
       case 'NOTIFICACIONES_DESACTIVADAS':
         return `${mensajeBase}. No se envió el correo porque las notificaciones al tutor están desactivadas para este alumno.`;
       case 'TUTOR_SIN_CORREO':
         return `${mensajeBase}. No se envió el correo porque el alumno no tiene correo del tutor registrado.`;
       case 'MOVIMIENTO_NO_ENCONTRADO':
         return `${mensajeBase}. No se encontró el movimiento para generar la notificación.`;
       case 'ERROR_ENVIO_CORREO':
         return `${mensajeBase}. El movimiento quedó registrado, pero falló el envío del correo. Revisa la terminal del backend.`;
       case 'TIPO_PERSONA_NO_NOTIFICABLE':
         return mensajeBase;
       default:
         return `${mensajeBase}. No se pudo confirmar el envío del correo al tutor.`;
     }
   }
   registrarEntrada(): void {
     if (!this.alumno) {
       this.mensajeMovimiento = 'Primero debes identificar al alumno.';
       return;
     }
     this.mensajeMovimiento = 'Registrando entrada...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'ESTUDIANTE',
       id_persona: this.alumno.id_alumno,
       tipo_movimiento: 'ENTRADA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimiento = this.mensajeResultadoMovimiento(respuesta);
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimiento =
           error.error?.mensaje || 'No se pudo registrar la entrada.';
       }
     });
   }
   registrarSalida(): void {
     if (!this.alumno) {
       this.mensajeMovimiento = 'Primero debes identificar al alumno.';
       return;
     }
     this.mensajeMovimiento = 'Registrando salida...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'ESTUDIANTE',
       id_persona: this.alumno.id_alumno,
       tipo_movimiento: 'SALIDA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimiento = this.mensajeResultadoMovimiento(respuesta);
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimiento =
           error.error?.mensaje || 'No se pudo registrar la salida.';
       }
     });
   }
   // =========================================================
   // DOCENTES: BÚSQUEDA Y REGISTRO
   // =========================================================
   buscarDocente(): void {
     const busqueda = this.busquedaDocente.trim();
     if (!busqueda) {
       this.mensajeBusquedaDocente =
         'Escribe un número de empleado, nombre o correo.';
       this.docentesEncontrados = [];
       return;
     }
     this.mensajeBusquedaDocente = 'Buscando...';
     this.docentesEncontrados = [];
     this.docenteSeleccionado = null;
     this.docenteRegistrado = null;
     this.docentesService.buscarDocentes(busqueda).subscribe({
       next: docentes => {
         this.docentesEncontrados = docentes;
         this.mensajeBusquedaDocente = docentes.length === 0
           ? 'No se encontró ningún docente.'
           : `${docentes.length} docente(s) encontrado(s).`;
       },
       error: error => {
         console.error('Error al buscar docentes:', error);
         this.docentesEncontrados = [];
         this.mensajeBusquedaDocente =
           'Ocurrió un error al buscar docentes.';
       }
     });
   }
   seleccionarDocente(docente: Docente): void {
     this.docenteSeleccionado = docente;
     this.docenteRegistrado = docente;
     this.mensajeBusquedaDocente =
       'Docente seleccionado correctamente.';
     this.mensajeMovimientoDocente = '';
   }
   mostrarFormularioNuevoDocente(): void {
     this.mostrarRegistroDocente = true;
     this.docenteSeleccionado = null;
     this.docenteRegistrado = null;
     this.mensajeDocente = '';
     this.mensajeMovimientoDocente = '';
   }
   cancelarRegistroDocente(): void {
     this.mostrarRegistroDocente = false;
     this.docente = {
       numero_empleado: '',
       nombre: '',
       apellidos: '',
       correo: '',
       telefono: ''
     };
     this.mensajeDocente = '';
   }
   registrarDocente(): void {
     this.mensajeDocente = 'Registrando docente...';
     this.docenteRegistrado = null;
     this.docentesService.registrarDocente(this.docente).subscribe({
       next: respuesta => {
         this.mensajeDocente =
           respuesta.mensaje || 'Docente registrado correctamente.';
         this.docenteRegistrado = {
           id_docente: respuesta.id_docente,
           ...this.docente
         };
         this.mostrarRegistroDocente = false;
         this.docente = {
           numero_empleado: '',
           nombre: '',
           apellidos: '',
           correo: '',
           telefono: ''
         };
         this.mensajeMovimientoDocente =
           'Ahora puedes registrar la entrada o salida.';
         this.recargarRegistrosSiEsNecesario('DOCENTES');
       },
       error: error => {
         console.error(error);
         this.mensajeDocente =
           error.error?.mensaje || 'No se pudo registrar el docente.';
       }
     });
   }
   registrarEntradaDocente(): void {
     if (!this.docenteRegistrado?.id_docente) {
       this.mensajeMovimientoDocente =
         'Primero debes seleccionar o registrar al docente.';
       return;
     }
     this.mensajeMovimientoDocente = 'Registrando entrada...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'DOCENTE',
       id_persona: this.docenteRegistrado.id_docente,
       tipo_movimiento: 'ENTRADA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoDocente = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoDocente =
           error.error?.mensaje || 'No se pudo registrar la entrada.';
       }
     });
   }
   registrarSalidaDocente(): void {
     if (!this.docenteRegistrado?.id_docente) {
       this.mensajeMovimientoDocente =
         'Primero debes seleccionar o registrar al docente.';
       return;
     }
     this.mensajeMovimientoDocente = 'Registrando salida...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'DOCENTE',
       id_persona: this.docenteRegistrado.id_docente,
       tipo_movimiento: 'SALIDA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoDocente = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoDocente =
           error.error?.mensaje || 'No se pudo registrar la salida.';
       }
     });
   }
   // =========================================================
   // ADMINISTRATIVOS: BÚSQUEDA Y REGISTRO
   // =========================================================
buscarAdministrativo(): void {
  const busqueda = this.busquedaAdministrativo.trim();
  if (!busqueda) {
    this.mensajeBusquedaAdministrativo =
      'Escribe un número de empleado, nombre o correo.';
    this.administrativosEncontrados = [];
    this.administrativoSeleccionado = null;
    return;
  }
  this.mensajeBusquedaAdministrativo = 'Buscando...';
  this.administrativosEncontrados = [];
  this.administrativoSeleccionado = null;
  this.administrativoRegistrado = null;
  this.administrativosService.buscarAdministrativos(busqueda).subscribe({
    next: (administrativos) => {
      this.administrativosEncontrados = administrativos;
      this.mensajeBusquedaAdministrativo =
        administrativos.length === 0
          ? 'No se encontró ningún administrativo. Puedes registrar uno nuevo.'
          : `${administrativos.length} administrativo(s) encontrado(s).`;
    },
    error: (error) => {
      console.error('Error al buscar administrativos:', error);
      console.error('Estado HTTP:', error.status);
      console.error('Respuesta del servidor:', error.error);
      this.administrativosEncontrados = [];
      if (error.status === 401) {
        this.mensajeBusquedaAdministrativo =
          'La sesión no está autorizada. Inicia sesión nuevamente.';
      } else if (error.status === 404) {
        this.mensajeBusquedaAdministrativo =
          'No existe la ruta de búsqueda en el servidor.';
      } else if (error.status === 500) {
        this.mensajeBusquedaAdministrativo =
          'Error interno del servidor. Revisa la terminal de Node.js.';
      } else {
        this.mensajeBusquedaAdministrativo =
          'No fue posible buscar. Revisa la conexión con el servidor.';
      }
    }
  });
}
   seleccionarAdministrativo(administrativo: Administrativo): void {
     this.administrativoSeleccionado = administrativo;
     this.administrativoRegistrado = administrativo;
     this.mensajeBusquedaAdministrativo =
       'Personal administrativo seleccionado correctamente.';
     this.mensajeMovimientoAdministrativo = '';
   }
   mostrarFormularioNuevoAdministrativo(): void {
     this.mostrarRegistroAdministrativo = true;
     this.administrativoSeleccionado = null;
     this.administrativoRegistrado = null;
     this.mensajeAdministrativo = '';
     this.mensajeMovimientoAdministrativo = '';
   }
   cancelarRegistroAdministrativo(): void {
     this.mostrarRegistroAdministrativo = false;
     this.administrativo = {
       numero_empleado: '',
       nombre: '',
       apellidos: '',
       departamento: '',
       puesto: '',
       correo: '',
       telefono: ''
     };
     this.mensajeAdministrativo = '';
   }
   registrarAdministrativo(): void {
     this.mensajeAdministrativo =
       'Registrando personal administrativo...';
     this.administrativoRegistrado = null;
     this.administrativosService
       .registrarAdministrativo(this.administrativo)
       .subscribe({
         next: respuesta => {
           this.mensajeAdministrativo =
             respuesta.mensaje ||
             'Personal administrativo registrado correctamente.';
           this.administrativoRegistrado = {
             id_administrativo: respuesta.id_administrativo,
             ...this.administrativo
           };
           this.mostrarRegistroAdministrativo = false;
           this.administrativo = {
             numero_empleado: '',
             nombre: '',
             apellidos: '',
             departamento: '',
             puesto: '',
             correo: '',
             telefono: ''
           };
           this.mensajeMovimientoAdministrativo =
             'Ahora puedes registrar la entrada o salida.';
           this.recargarRegistrosSiEsNecesario('ADMINISTRATIVOS');
         },
         error: error => {
           console.error(error);
           this.mensajeAdministrativo =
             error.error?.mensaje ||
             'No se pudo registrar el administrativo.';
         }
       });
   }
   registrarEntradaAdministrativo(): void {
     if (!this.administrativoRegistrado?.id_administrativo) {
       this.mensajeMovimientoAdministrativo =
         'Primero debes seleccionar o registrar al administrativo.';
       return;
     }
     this.mensajeMovimientoAdministrativo = 'Registrando entrada...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'ADMINISTRATIVO',
       id_persona: this.administrativoRegistrado.id_administrativo,
       tipo_movimiento: 'ENTRADA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoAdministrativo = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoAdministrativo =
           error.error?.mensaje || 'No se pudo registrar la entrada.';
       }
     });
   }
   registrarSalidaAdministrativo(): void {
     if (!this.administrativoRegistrado?.id_administrativo) {
       this.mensajeMovimientoAdministrativo =
         'Primero debes seleccionar o registrar al administrativo.';
       return;
     }
     this.mensajeMovimientoAdministrativo = 'Registrando salida...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'ADMINISTRATIVO',
       id_persona: this.administrativoRegistrado.id_administrativo,
       tipo_movimiento: 'SALIDA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoAdministrativo = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoAdministrativo =
           error.error?.mensaje || 'No se pudo registrar la salida.';
       }
     });
   }
   // =========================================================
   // VISITANTES: REGISTRO
   // =========================================================
buscarVisitante(): void {
  const busqueda = this.busquedaVisitante.trim();
  if (!busqueda) {
    this.mensajeBusquedaVisitante =
      'Escribe el nombre, los apellidos o el teléfono del visitante.';
    this.visitantesEncontrados = [];
    return;
  }
  this.mensajeBusquedaVisitante = 'Buscando visitantes...';
  this.visitantesEncontrados = [];
  this.visitantesService.buscarVisitantes(busqueda).subscribe({
    next: (visitantes) => {
      this.visitantesEncontrados = visitantes;
      this.mensajeBusquedaVisitante =
        visitantes.length === 0
          ? 'No se encontraron visitantes con esos datos.'
          : `Se encontraron ${visitantes.length} visitante(s). Selecciona a la persona correcta.`;
    },
    error: (error) => {
      console.error('Error al buscar visitantes:', error);
      console.error('Respuesta del servidor:', error?.error);
      this.visitantesEncontrados = [];
      this.mensajeBusquedaVisitante =
        error?.status === 404
          ? 'La ruta de búsqueda de visitantes no existe en el servidor.'
          : 'No fue posible buscar visitantes. Revisa el servidor.';
    }
  });
}
seleccionarVisitante(visitante: Visitante): void {
  this.visitanteRegistrado = visitante;
  this.mensajeMovimientoVisitante = '';
  this.mensajeBusquedaVisitante =
    'Visitante seleccionado correctamente.';
}
   registrarVisitante(): void {
     this.mensajeVisitante = 'Registrando visitante...';
     this.visitanteRegistrado = null;
     this.mensajeMovimientoVisitante = '';
     this.visitantesService.registrarVisitante(this.visitante)
       .subscribe({
         next: respuesta => {
           this.mensajeVisitante =
             respuesta.mensaje || 'Visitante registrado correctamente.';
           this.visitanteRegistrado = {
             id_visitante: respuesta.id_visitante,
             ...this.visitante
           };
           this.visitante = {
             nombre: '',
             apellidos: '',
             departamento_visitar: '',
             persona_visitar: '',
             asunto: '',
             telefono: '',
             institucion_procedencia: ''
           };
           this.mensajeMovimientoVisitante =
             'Ahora puedes registrar la entrada o salida.';
           this.recargarRegistrosSiEsNecesario('VISITANTES');
         },
         error: error => {
           console.error('Error al registrar visitante:', error);
           this.mensajeVisitante =
             error.error?.mensaje || 'No se pudo registrar el visitante.';
         }
       });
   }
   registrarEntradaVisitante(): void {
     if (!this.visitanteRegistrado?.id_visitante) {
       this.mensajeMovimientoVisitante =
         'Primero debes registrar al visitante.';
       return;
     }
     this.mensajeMovimientoVisitante = 'Registrando entrada...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'VISITANTE',
       id_persona: this.visitanteRegistrado.id_visitante,
       tipo_movimiento: 'ENTRADA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoVisitante = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoVisitante =
           error.error?.mensaje || 'No se pudo registrar la entrada.';
       }
     });
   }
   registrarSalidaVisitante(): void {
     if (!this.visitanteRegistrado?.id_visitante) {
       this.mensajeMovimientoVisitante =
         'Primero debes registrar al visitante.';
       return;
     }
     this.mensajeMovimientoVisitante = 'Registrando salida...';
     this.movimientosService.registrarMovimiento({
       tipo_persona: 'VISITANTE',
       id_persona: this.visitanteRegistrado.id_visitante,
       tipo_movimiento: 'SALIDA'
     }).subscribe({
       next: respuesta => {
         this.mensajeMovimientoVisitante = respuesta.mensaje;
         this.cargarPersonasDentro();
       },
       error: error => {
         console.error(error);
         this.mensajeMovimientoVisitante =
           error.error?.mensaje || 'No se pudo registrar la salida.';
       }
     });
   }
   // =========================================================
   // PERSONAS DENTRO DEL ITSC
   // =========================================================
   cargarPersonasDentro(): void {
     this.cargandoPersonasDentro = true;
     this.mensajePersonasDentro = '';
     this.personasDentroService.obtenerPersonasDentro().subscribe({
       next: personas => {
         this.personasDentro = personas || [];
         this.cargandoPersonasDentro = false;
         if (this.personasDentro.length === 0) {
           this.mensajePersonasDentro =
             'Actualmente no hay personas dentro del ITSC.';
         }
       },
       error: error => {
         console.error('Error al cargar personas dentro:', error);
         this.personasDentro = [];
         this.cargandoPersonasDentro = false;
         this.mensajePersonasDentro =
           'No se pudieron cargar las personas dentro del ITSC.';
       }
     });
   }
   // =========================================================
   // FORMATO DE FECHAS
   // =========================================================
   formatearHora(fecha: string): string {
     if (!fecha) {
       return '';
     }
     let fechaConvertida: Date;
     // Evita desplazamientos de hora al recibir fechas de MySQL
     // con formato YYYY-MM-DD HH:mm:ss.
     const coincidencia = String(fecha).trim().match(
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
);
     if (coincidencia) {
       const [, anio, mes, dia, horas, minutos, segundos] =
         coincidencia;
       fechaConvertida = new Date(
         Number(anio),
         Number(mes) - 1,
         Number(dia),
         Number(horas),
         Number(minutos),
         Number(segundos ?? 0)
       );
     } else {
       fechaConvertida = new Date(fecha);
     }
     if (Number.isNaN(fechaConvertida.getTime())) {
       return String(fecha);
     }
     return fechaConvertida.toLocaleTimeString('es-MX', {
       hour: '2-digit',
       minute: '2-digit',
       second: '2-digit',
       hour12: true
     });
   }
      formatearFechaHora(fechaHora: string | Date | null | undefined): string {
     if (!fechaHora) {
       return '';
     }
     const fecha = typeof fechaHora === 'string'
       ? new Date(fechaHora.replace(' ', 'T'))
       : new Date(fechaHora);
     if (Number.isNaN(fecha.getTime())) {
       return String(fechaHora);
     }
     return fecha.toLocaleString('es-MX', {
       day: '2-digit',
       month: '2-digit',
       year: 'numeric',
       hour: '2-digit',
       minute: '2-digit',
       second: '2-digit',
       hour12: true
     });
   }
   obtenerTipoPersona(tipo: string): string {
     switch (tipo) {
       case 'ESTUDIANTE':
         return 'Estudiante';
       case 'DOCENTE':
         return 'Docente';
       case 'ADMINISTRATIVO':
         return 'Administrativo';
       case 'VISITANTE':
         return 'Visitante';
       default:
         return tipo;
     }
   }
   // =========================================================
   // CARGAR REGISTROS DE ADMINISTRACIÓN
   // =========================================================
   cargarRegistrosAdministracion(): void {
     this.cargandoRegistrosAdministracion = true;
     this.mensajeAdministracion = '';
     switch (this.seccionAdministracion) {
       case 'ESTUDIANTES':
         this.alumnosService.obtenerAlumnos().subscribe({
           next: alumnos => {
             this.alumnosAdministracion = alumnos || [];
             this.finalizarCargaAdministracion(
               this.alumnosAdministracion.length,
               'estudiantes'
             );
           },
           error: error => {
             console.error('Error al cargar estudiantes:', error);
             this.mensajeAdministracion =
               'No se pudieron cargar los estudiantes. Verifica el backend.';
             this.cargandoRegistrosAdministracion = false;
           }
         });
         break;
       case 'DOCENTES':
         this.docentesService.obtenerDocentes().subscribe({
           next: docentes => {
             this.docentesAdministracion = docentes || [];
             this.finalizarCargaAdministracion(
               this.docentesAdministracion.length,
               'docentes'
             );
           },
           error: error => {
             console.error('Error al cargar docentes:', error);
             this.mensajeAdministracion =
               'No se pudieron cargar los docentes. Verifica el backend.';
             this.cargandoRegistrosAdministracion = false;
           }
         });
         break;
       case 'ADMINISTRATIVOS':
         this.administrativosService.obtenerAdministrativos().subscribe({
  next: administrativos => {
    console.log('Administrativos recibidos del backend:', administrativos);
    this.administrativosAdministracion = Array.isArray(administrativos)
      ? administrativos
      : [];
    this.finalizarCargaAdministracion(
      this.administrativosAdministracion.length,
      'registros administrativos'
    );
  },
  error: error => {
    console.error(
      'Error al cargar administrativos:',
      error.status,
      error.error || error.message
    );
    if (error.status === 401) {
      this.mensajeAdministracion =
        'Tu sesión ha expirado. Cierra sesión e inicia nuevamente.';
    } else if (error.status === 403) {
      this.mensajeAdministracion =
        'Tu usuario no tiene permisos para consultar los administrativos.';
    } else if (error.status === 500) {
      this.mensajeAdministracion =
        error.error?.mensaje ||
        'El servidor encontró un error al consultar los administrativos.';
    } else {
      this.mensajeAdministracion =
        'No se pudo conectar con el servidor. Verifica que el backend esté activo.';
    }
    this.cargandoRegistrosAdministracion = false;
  }
});
break;
       case 'VISITANTES':
         this.visitantesService.obtenerVisitantes().subscribe({
           next: visitantes => {
             this.visitantesAdministracion = visitantes || [];
             this.finalizarCargaAdministracion(
               this.visitantesAdministracion.length,
               'visitantes'
             );
           },
           error: error => {
             console.error('Error al cargar visitantes:', error);
             this.mensajeAdministracion =
               'No se pudieron cargar los visitantes. Verifica el backend.';
             this.cargandoRegistrosAdministracion = false;
           }
         });
         break;
     }
   }
   private finalizarCargaAdministracion(
     cantidad: number,
     nombre: string
   ): void {
     this.cargandoRegistrosAdministracion = false;
     this.mensajeAdministracion = cantidad === 0
       ? `No hay ${nombre} registrados.`
       : `Se cargaron ${cantidad} ${nombre}.`;
   }
   private recargarRegistrosSiEsNecesario(
     seccion: SeccionAdministracion
   ): void {
     if (
       this.mostrarAdministracion &&
       this.seccionAdministracion === seccion
     ) {
       this.cargarRegistrosAdministracion();
     }
   }
   // =========================================================
   // ABRIR Y CERRAR ADMINISTRACIÓN
   // =========================================================
   // =========================================================
   // HISTORIAL DE AUDITORÍA
   // =========================================================
   abrirAuditoria(): void {
     if (!this.esAdministrador) return;
     this.vistaActual = 'AUDITORIA';
     this.tipoSeleccionado = '';
     this.mostrarAdministracion = false;
     this.cancelarEdicion();
     this.detenerActualizacionEstadisticas();
     this.paginaAuditoria = 1;
     this.consultarAuditoria();
   }
   consultarAuditoria(): void {
     if (!this.esAdministrador) {
       this.registrosAuditoria = [];
       this.errorAuditoria = 'No tienes permisos para consultar el historial de auditoría.';
       return;
     }
     this.cargandoAuditoria = true;
     this.errorAuditoria = '';
     const params: Record<string, string | number> = {
       pagina: this.paginaAuditoria,
       limite: this.limiteAuditoria
     };
     if (this.filtroUsuarioAuditoria.trim()) params['usuario'] = this.filtroUsuarioAuditoria.trim();
     if (this.filtroAccionAuditoria) params['accion'] = this.filtroAccionAuditoria;
     if (this.filtroModuloAuditoria) params['modulo'] = this.filtroModuloAuditoria;
     if (this.filtroResultadoAuditoria) params['resultado'] = this.filtroResultadoAuditoria;
     if (this.fechaDesdeAuditoria) params['desde'] = this.fechaDesdeAuditoria;
     if (this.fechaHastaAuditoria) params['hasta'] = this.fechaHastaAuditoria;
     this.http.get<any>(`${this.API_URL}/administracion/auditoria`, {
       params,
       withCredentials: true
     }).subscribe({
       next: respuesta => {
         this.registrosAuditoria = Array.isArray(respuesta?.registros) ? respuesta.registros : [];
         this.totalAuditoria = Number(respuesta?.total) || 0;
         this.paginaAuditoria = Number(respuesta?.pagina) || this.paginaAuditoria;
         this.limiteAuditoria = Number(respuesta?.limite) || this.limiteAuditoria;
         this.totalPaginasAuditoria = Number(respuesta?.total_paginas) || 0;
         this.cargandoAuditoria = false;
       },
       error: error => {
         console.error('Error al consultar el historial de auditoría:', error);
         this.registrosAuditoria = [];
         this.totalAuditoria = 0;
         this.totalPaginasAuditoria = 0;
         this.cargandoAuditoria = false;
         if (error?.status === 401) {
           this.errorAuditoria = 'Tu sesión expiró. Inicia sesión nuevamente.';
         } else if (error?.status === 403) {
           this.errorAuditoria = 'Tu usuario no tiene permisos para consultar el historial de auditoría.';
         } else {
           this.errorAuditoria = error?.error?.mensaje || 'No fue posible cargar el historial de auditoría. Verifica el servidor.';
         }
       }
     });
   }
   aplicarFiltrosAuditoria(): void {
     if (this.fechaDesdeAuditoria && this.fechaHastaAuditoria && this.fechaDesdeAuditoria > this.fechaHastaAuditoria) {
       this.errorAuditoria = 'La fecha inicial no puede ser posterior a la fecha final.';
       return;
     }
     this.paginaAuditoria = 1;
     this.consultarAuditoria();
   }
   limpiarFiltrosAuditoria(): void {
     this.filtroUsuarioAuditoria = '';
     this.filtroAccionAuditoria = '';
     this.filtroModuloAuditoria = '';
     this.filtroResultadoAuditoria = '';
     this.fechaDesdeAuditoria = '';
     this.fechaHastaAuditoria = '';
     this.paginaAuditoria = 1;
     this.consultarAuditoria();
   }
   cambiarPaginaAuditoria(direccion: -1 | 1): void {
     const nuevaPagina = this.paginaAuditoria + direccion;
     if (nuevaPagina < 1 || nuevaPagina > this.totalPaginasAuditoria || this.cargandoAuditoria) return;
     this.paginaAuditoria = nuevaPagina;
     this.consultarAuditoria();
   }
   formatearFechaAuditoria(fecha: string | Date | null | undefined): string {
     if (!fecha) return '—';
     return this.formatearFechaHora(fecha);
   }
   abrirAdministracion(): void {
     this.vistaActual = 'ADMINISTRACION';
    this.detenerActualizacionEstadisticas();
    this.mostrarAdministracion = true;
     this.tipoSeleccionado = '';
     this.cancelarEdicion();
     this.seccionAdministracion = 'ESTUDIANTES';
     this.busquedaAdministracion = '';
     this.mensajeAdministracion = '';
     this.cargarRegistrosAdministracion();
     this.cargarPersonasDentro();
   }
   cerrarAdministracion(): void {
     this.vistaActual = 'INICIO';
    this.cancelarEdicion();
     this.mostrarAdministracion = false;
     this.busquedaAdministracion = '';
     this.mensajeAdministracion = '';
   }
 seleccionarSeccionAdministracion(
   seccion: SeccionAdministracion
 ): void {
   this.cancelarEdicion();
   // Limpiar la búsqueda y los mensajes anteriores.
   this.busquedaAdministracion = '';
   this.mensajeAdministracion = '';
   // Cambiar explícitamente la categoría seleccionada.
   this.seccionAdministracion = seccion;
   // Evitar mostrar información de una categoría anterior.
   this.alumnosAdministracion = [];
   this.docentesAdministracion = [];
   this.administrativosAdministracion = [];
   this.visitantesAdministracion = [];
   // La sección de importación tiene su propio componente y no carga listados.
   if (seccion !== 'IMPORTAR') {
     this.cargarRegistrosAdministracion();
   }
 }
 
 // =====================================================
// HISTORIAL DE AUDITORÍA
// =====================================================

registrosAuditoria: any[] = [];

cargandoAuditoria = false;
errorAuditoria = '';

totalAuditoria = 0;
paginaAuditoria = 1;
limiteAuditoria = 20;
totalPaginasAuditoria = 0;

filtroUsuarioAuditoria = '';
filtroAccionAuditoria = '';
filtroModuloAuditoria = '';
filtroResultadoAuditoria = '';

fechaDesdeAuditoria = '';
fechaHastaAuditoria = '';
 
   // =========================================================
   // ABRIR FORMULARIO DE EDICIÓN
   // =========================================================
   editarAlumno(alumno: Alumno): void {
   this.tipoRegistroEditando = 'ESTUDIANTES';
   this.idRegistroEditando = Number(alumno.id_alumno);
   this.formularioEdicion = {
     ...alumno,
     id_carrera: alumno.id_carrera ?? '',
     tutor_nombre: alumno.tutor_nombre ?? '',
     tutor_telefono: alumno.tutor_telefono ?? '',
     tutor_correo: (alumno as any).tutor_correo ?? '',
     tutor_notificaciones:
       Number(alumno.tutor_notificaciones) === 1 ? 1 : 0
   };
   this.mensajeEdicion = '';
   this.mostrarFormularioEdicion = true;
 }
   editarDocente(docente: Docente): void {
     this.tipoRegistroEditando = 'DOCENTES';
     this.idRegistroEditando = Number(docente.id_docente);
     this.formularioEdicion = { ...docente };
     this.mensajeEdicion = '';
     this.mostrarFormularioEdicion = true;
   }
   editarAdministrativo(administrativo: Administrativo): void {
     this.tipoRegistroEditando = 'ADMINISTRATIVOS';
     this.idRegistroEditando = Number(administrativo.id_administrativo);
     this.formularioEdicion = { ...administrativo };
     this.mensajeEdicion = '';
     this.mostrarFormularioEdicion = true;
   }
   editarVisitante(visitante: Visitante): void {
     this.tipoRegistroEditando = 'VISITANTES';
     this.idRegistroEditando = Number(visitante.id_visitante);
     this.formularioEdicion = { ...visitante };
     this.mensajeEdicion = '';
     this.mostrarFormularioEdicion = true;
   }
   // =========================================================
   // CANCELAR EDICIÓN
   // =========================================================
   cancelarEdicion(): void {
     this.mostrarFormularioEdicion = false;
     this.tipoRegistroEditando = '';
     this.idRegistroEditando = null;
     this.formularioEdicion = {};
     this.mensajeEdicion = '';
     this.guardandoEdicion = false;
   }
   // =========================================================
   // GUARDAR CAMBIOS EN MYSQL
   // =========================================================
   guardarEdicion(): void {
     if (
       !this.tipoRegistroEditando ||
       this.idRegistroEditando === null
     ) {
       this.mensajeEdicion =
         'No se pudo identificar el registro que deseas editar.';
       return;
     }
     const nombre = this.formularioEdicion['nombre'];
     const apellidos = this.formularioEdicion['apellidos'];
     if (
       !String(nombre ?? '').trim() ||
       !String(apellidos ?? '').trim()
     ) {
       this.mensajeEdicion =
         'El nombre y los apellidos son obligatorios.';
       return;
     }
     this.guardandoEdicion = true;
     this.mensajeEdicion = 'Guardando cambios...';
     let solicitud: Observable<any>;
     switch (this.tipoRegistroEditando) {
       case 'ESTUDIANTES': {
         const tutorNombre = String(
           this.formularioEdicion['tutor_nombre'] ?? ''
         ).trim();
         const tutorCorreo = String(
   this.formularioEdicion['tutor_correo'] ?? ''
 ).trim();
         let tutorTelefono = String(
           this.formularioEdicion['tutor_telefono'] ?? ''
         ).trim();
         const notificacionesActivadas =
           Number(this.formularioEdicion['tutor_notificaciones']) === 1;
         if (
   notificacionesActivadas &&
   (!tutorNombre || !tutorCorreo)
 ) {
   this.guardandoEdicion = false;
   this.mensajeEdicion =
     'Para activar las notificaciones, ingresa el nombre y correo electrónico del tutor.';
   return;
 }
 if (notificacionesActivadas) {
   const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
     tutorCorreo
   );
   if (!correoValido) {
     this.guardandoEdicion = false;
     this.mensajeEdicion =
       'Ingresa un correo electrónico válido para el tutor.';
     return;
   }
 }
         if (notificacionesActivadas) {
           tutorTelefono = tutorTelefono.replace(/[\s()-]/g, '');
           if (!/^\+?[0-9]{10,15}$/.test(tutorTelefono)) {
             this.guardandoEdicion = false;
             this.mensajeEdicion =
               'El teléfono del tutor debe tener entre 10 y 15 dígitos. Puedes incluir +52.';
             return;
           }
         }
         const datos = {
           numero_control: this.formularioEdicion['numero_control'],
           nombre: String(this.formularioEdicion['nombre'] ?? '').trim(),
           apellidos: String(this.formularioEdicion['apellidos'] ?? '').trim(),
           edad: this.formularioEdicion['edad'],
           semestre: this.formularioEdicion['semestre'],
           grupo: this.formularioEdicion['grupo'],
           correo: this.formularioEdicion['correo'],
           telefono: this.formularioEdicion['telefono'],
           estado: this.formularioEdicion['estado'],
           id_carrera: this.formularioEdicion['id_carrera'],
           tutor_nombre: tutorNombre,
           tutor_telefono: tutorTelefono,
           tutor_correo: tutorCorreo,
           tutor_notificaciones: notificacionesActivadas ? 1 : 0
         };
         solicitud = this.alumnosService.actualizarAlumno(
           this.idRegistroEditando,
           datos
         );
         break;
       }
       case 'DOCENTES': {
         const datos = {
           numero_empleado: this.formularioEdicion['numero_empleado'],
           nombre: this.formularioEdicion['nombre'],
           apellidos: this.formularioEdicion['apellidos'],
           correo: this.formularioEdicion['correo'],
           telefono: this.formularioEdicion['telefono'],
           estado: this.formularioEdicion['estado']
         };
         solicitud = this.docentesService.actualizarDocente(
           this.idRegistroEditando,
           datos
         );
         break;
       }
       case 'ADMINISTRATIVOS': {
         const datos = {
           numero_empleado: this.formularioEdicion['numero_empleado'],
           nombre: this.formularioEdicion['nombre'],
           apellidos: this.formularioEdicion['apellidos'],
           departamento: this.formularioEdicion['departamento'],
           puesto: this.formularioEdicion['puesto'],
           correo: this.formularioEdicion['correo'],
           telefono: this.formularioEdicion['telefono'],
           estado: this.formularioEdicion['estado']
         };
         solicitud = this.administrativosService.actualizarAdministrativo(
           this.idRegistroEditando,
           datos
         );
         break;
       }
       case 'VISITANTES': {
         const datos = {
           nombre: this.formularioEdicion['nombre'],
           apellidos: this.formularioEdicion['apellidos'],
           departamento_visitar: this.formularioEdicion['departamento_visitar'],
           persona_visitar: this.formularioEdicion['persona_visitar'],
           asunto: this.formularioEdicion['asunto'],
           telefono: this.formularioEdicion['telefono'],
           institucion_procedencia:
             this.formularioEdicion['institucion_procedencia']
         };
         solicitud = this.visitantesService.actualizarVisitante(
           this.idRegistroEditando,
           datos
         );
         break;
       }
       default:
         this.guardandoEdicion = false;
         this.mensajeEdicion = 'Tipo de registro no válido.';
         return;
     }
     solicitud.subscribe({
       next: respuesta => {
         this.mensajeEdicion =
           respuesta?.mensaje ||
           'Los cambios se guardaron correctamente.';
         this.guardandoEdicion = false;
         this.mostrarFormularioEdicion = false;
         this.tipoRegistroEditando = '';
         this.idRegistroEditando = null;
         this.formularioEdicion = {};
         this.cargarRegistrosAdministracion();
       },
       error: error => {
         console.error('Error al actualizar el registro:', error);
         this.guardandoEdicion = false;
         this.mensajeEdicion =
           error.error?.mensaje ||
           error.error?.error ||
           'No se pudieron guardar los cambios. Verifica el servidor.';
       }
     });
   }
// =====================================================
// ESCÁNER QR DE ESTUDIANTES
// =====================================================
mostrarEscanerQR = false;
cargandoAlumnoQR = false;
alumnoQR: any = null;
codigoQRLeido = '';
mensajeQR = '';
registrandoMovimientoQR = false;
abrirEscanerQR(): void {
  if (!this.puedeRegistrarMovimientos) {
    this.mensajeQR = 'Tu rol no tiene permisos para registrar movimientos.';
    return;
  }
  this.alumnoQR = null;
  this.codigoQRLeido = '';
  this.mensajeQR = '';
  this.mostrarEscanerQR = true;
}
cerrarEscanerQR(): void {
  this.mostrarEscanerQR = false;
}
procesarCodigoQR(codigo: string): void {
  if (!this.puedeRegistrarMovimientos) {
    this.mensajeQR = 'No tienes permisos para registrar movimientos.';
    this.cerrarEscanerQR();
    return;
  }
  const numeroControl = String(codigo || '').trim();
  if (!numeroControl) {
    this.mensajeQR = 'El código QR no contiene un número de control válido.';
    return;
  }
  this.codigoQRLeido = numeroControl;
  this.numeroControl = numeroControl;
  this.cargandoAlumnoQR = true;
  this.alumnoQR = null;
  this.alumno = null;
  this.mensajeQR = '';
  this.mensaje = '';
  this.mensajeMovimiento = '';
  // Cierra el escáner y detiene la cámara después de leer el código.
  this.cerrarEscanerQR();
  this.http.get<any>(
    `${this.API_URL}/alumnos/${encodeURIComponent(numeroControl)}`,
    { withCredentials: true }
  ).subscribe({
    next: respuesta => {
      const estudiante = respuesta?.alumno ?? respuesta;
      if (!estudiante?.id_alumno) {
        this.alumnoQR = null;
        this.alumno = null;
        this.mensajeQR =
          'No se encontró un estudiante con ese número de control.';
        this.mensaje = this.mensajeQR;
        this.cargandoAlumnoQR = false;
        return;
      }
      // Guarda al estudiante en ambas variables.
      this.alumnoQR = estudiante;
      this.alumno = estudiante;
      // Mantiene visible el número de control en el buscador.
      this.numeroControl = estudiante.numero_control || numeroControl;
      this.mensajeQR = 'Estudiante identificado correctamente.';
      this.mensaje = '';
      this.cargandoAlumnoQR = false;
    },
    error: error => {
      this.alumnoQR = null;
      this.alumno = null;
      this.cargandoAlumnoQR = false;
      this.mensajeQR =
        error?.error?.mensaje ||
        'No se encontró el estudiante o no fue posible consultar el servidor.';
      this.mensaje = this.mensajeQR;
      console.error(
        'Error al buscar alumno mediante QR:',
        error
      );
    }
  });
}
registrarMovimientoQR(tipoMovimiento: 'ENTRADA' | 'SALIDA'): void {
  if (!this.puedeRegistrarMovimientos) {
    this.mensajeQR = 'No tienes permisos para registrar movimientos.';
    return;
  }
  if (!this.alumnoQR?.id_alumno || this.registrandoMovimientoQR) {
    return;
  }
  this.registrandoMovimientoQR = true;
  this.mensajeQR = '';
  const movimiento = {
    tipo_persona: 'ESTUDIANTE',
    id_persona: this.alumnoQR.id_alumno,
    tipo_movimiento: tipoMovimiento
  };
  this.http.post<any>(
    `${this.API_URL}/movimientos`,
    movimiento,
    { withCredentials: true }
  ).subscribe({
    next: respuesta => {
      this.registrandoMovimientoQR = false;
      this.mensajeQR =
        respuesta?.mensaje ||
        `Se registró correctamente la ${tipoMovimiento.toLowerCase()} del estudiante.`;
      this.cargarPersonasDentro();
    },
    error: error => {
      this.registrandoMovimientoQR = false;
      this.mensajeQR =
        error?.error?.mensaje ||
        'No fue posible registrar el movimiento.';
      console.error('Error al registrar movimiento QR:', error);
    }
  });
}
registrarSalidaDesdePersonasDentro(persona: PersonaDentro): void {
  if (persona.tipo_persona !== 'ADMINISTRATIVO') {
    return;
  }
  if (!persona.id_persona || persona.tipo_movimiento !== 'ENTRADA') {
    this.mensajePersonasDentro =
      'No se puede registrar la salida: revisa el último movimiento.';
    return;
  }
  const confirmar = window.confirm(
    `¿Deseas registrar la salida de ${persona.nombre}?`
  );
  if (!confirmar) {
    return;
  }
  this.cargandoPersonasDentro = true;
  this.mensajePersonasDentro = '';
  this.movimientosService.registrarMovimiento({
    tipo_persona: 'ADMINISTRATIVO',
    id_persona: Number(persona.id_persona),
    tipo_movimiento: 'SALIDA'
  }).subscribe({
    next: respuesta => {
      this.mensajePersonasDentro =
        respuesta?.mensaje || 'Salida registrada correctamente.';
      this.cargarPersonasDentro();
    },
    error: error => {
      console.error('Error al registrar salida del administrativo:', error);
      this.cargandoPersonasDentro = false;
      this.mensajePersonasDentro =
        error?.error?.mensaje ||
        'No se pudo registrar la salida. Verifica la conexión con el servidor.';
    }
  });
  
}
tipoAvisoAbierto: 'legal' | 'privacidad' | 'cookies' | null = null;
abrirAviso(tipo: 'legal' | 'privacidad' | 'cookies'): void {
  this.tipoAvisoAbierto = tipo;
}
cerrarAviso(): void {
  this.tipoAvisoAbierto = null;
}
 }