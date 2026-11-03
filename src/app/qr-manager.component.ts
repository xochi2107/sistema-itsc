import {
  Component,
  Inject,
  OnInit,
  PLATFORM_ID
} from '@angular/core';

import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import QRCode from 'qrcode';
import { obtenerApiUrl } from './api.config';
interface AlumnoQR {
  id_alumno: number;
  numero_control: string;
  nombre: string;
  apellidos: string;
  carrera_nombre?: string;
  carrera?: string;
  clave_carrera?: string;
  semestre?: number | string;
  grupo?: string;
  estado?: number;
}

@Component({
  selector: 'app-qr-manager',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './qr-manager.component.html',
  styleUrl: './qr-manager.component.css'
})
export class QrManagerComponent implements OnInit {

  private readonly API_URL: string = obtenerApiUrl();
  private esNavegador: boolean;

  alumnos: AlumnoQR[] = [];
  busqueda = '';

  cargando = false;
  cargandoQR = false;
  generandoTodos = false;
  descargandoCredencial = false;

  mensaje = '';
  error = '';

  alumnoSeleccionado: AlumnoQR | null = null;
  imagenQR = '';

  constructor(
    private http: HttpClient,
    @Inject(PLATFORM_ID) platformId: object
  ) {
    this.esNavegador = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    if (this.esNavegador) {
      this.cargarAlumnos();
    }
  }

  get alumnosFiltrados(): AlumnoQR[] {
    const texto = this.busqueda.trim().toLowerCase();

    if (!texto) {
      return this.alumnos;
    }

    return this.alumnos.filter(alumno =>
      String(alumno.numero_control || '').toLowerCase().includes(texto) ||
      String(alumno.nombre || '').toLowerCase().includes(texto) ||
      String(alumno.apellidos || '').toLowerCase().includes(texto) ||
      this.obtenerCarrera(alumno).toLowerCase().includes(texto)
    );
  }

  obtenerNombreCompleto(alumno: AlumnoQR): string {
    return `${alumno.nombre || ''} ${alumno.apellidos || ''}`.trim();
  }

  obtenerCarrera(alumno: AlumnoQR): string {
    return String(
      alumno.carrera_nombre ||
      alumno.carrera ||
      alumno.clave_carrera ||
      ''
    ).trim();
  }

  obtenerSemestre(alumno: AlumnoQR): string {
    if (
      alumno.semestre === undefined ||
      alumno.semestre === null ||
      String(alumno.semestre).trim() === ''
    ) {
      return 'No disponible';
    }

    return `${alumno.semestre}° semestre`;
  }

  obtenerGrupo(alumno: AlumnoQR): string {
    return String(alumno.grupo || '').trim() || 'No disponible';
  }

  cargarAlumnos(): void {
    this.cargando = true;
    this.error = '';
    this.mensaje = '';

    this.http.get<any>(
      `${this.API_URL}/administracion/alumnos`,
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        let lista: any[] = [];

        if (Array.isArray(respuesta)) {
          lista = respuesta;
        } else if (Array.isArray(respuesta?.alumnos)) {
          lista = respuesta.alumnos;
        } else if (Array.isArray(respuesta?.registros)) {
          lista = respuesta.registros;
        } else if (Array.isArray(respuesta?.data)) {
          lista = respuesta.data;
        }

        this.alumnos = lista.filter(alumno =>
          alumno?.id_alumno &&
          String(alumno.numero_control || '').trim()
        );

        this.cargando = false;

        if (this.alumnos.length === 0) {
          this.mensaje = 'No se encontraron estudiantes registrados.';
        } else {
          this.mensaje =
            `Se cargaron ${this.alumnos.length} estudiantes.`;
        }
      },

      error: error => {
        this.cargando = false;

        this.error =
          error?.error?.mensaje ||
          'No fue posible cargar los estudiantes. Comprueba tu sesión y los permisos de administrador.';

        console.error('Error al cargar estudiantes para QR:', error);
      }
    });
  }

  async generarQR(alumno: AlumnoQR): Promise<void> {
    if (!this.esNavegador) return;

    const numeroControl = String(alumno.numero_control || '').trim();

    if (!numeroControl) {
      this.error = 'El estudiante no tiene número de control.';
      return;
    }

    this.cargandoQR = true;
    this.error = '';
    this.mensaje = '';

    try {
      const imagen = await QRCode.toDataURL(numeroControl, {
        errorCorrectionLevel: 'M',
        type: 'image/png',
        width: 400,
        margin: 3,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });

      this.alumnoSeleccionado = alumno;
      this.imagenQR = imagen;
      this.cargandoQR = false;

    } catch (error) {
      console.error('Error al generar QR:', error);

      this.error = 'No fue posible generar el código QR.';
      this.cargandoQR = false;
    }
  }

  async descargarQR(): Promise<void> {
    if (
      !this.esNavegador ||
      !this.imagenQR ||
      !this.alumnoSeleccionado ||
      this.descargandoCredencial
    ) {
      return;
    }

    this.descargandoCredencial = true;
    this.error = '';

    try {
      const alumno = this.alumnoSeleccionado;

      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 700;

      const contexto = canvas.getContext('2d');

      if (!contexto) {
        throw new Error('No fue posible crear la imagen de la credencial.');
      }

      // Fondo.
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, canvas.width, canvas.height);

      // Borde exterior.
      contexto.strokeStyle = '#cbd5e1';
      contexto.lineWidth = 8;
      contexto.strokeRect(8, 8, 1184, 684);

      // Encabezado.
      contexto.fillStyle = '#082f49';
      contexto.fillRect(8, 8, 1184, 145);

      contexto.fillStyle = '#ffffff';
      contexto.textAlign = 'center';
      contexto.font = 'bold 34px Arial';
      contexto.fillText(
        'INSTITUTO TECNOLÓGICO SUPERIOR DE CINTALAPA',
        600,
        65,
        1100
      );

      contexto.font = 'bold 25px Arial';
      contexto.fillText(
        'CREDENCIAL DE IDENTIFICACIÓN ESTUDIANTIL',
        600,
        112
      );

      // Nombre.
      contexto.textAlign = 'left';
      contexto.fillStyle = '#0f172a';
      contexto.font = 'bold 38px Arial';
      contexto.fillText(
        this.obtenerNombreCompleto(alumno),
        75,
        235,
        680
      );

      // Datos del estudiante.
      const datos = [
        ['NÚMERO DE CONTROL', alumno.numero_control],
        ['CARRERA', this.obtenerCarrera(alumno) || 'No disponible'],
        ['SEMESTRE', this.obtenerSemestre(alumno)],
        ['GRUPO', this.obtenerGrupo(alumno)]
      ];

      let posicionY = 325;

      for (const [etiqueta, valor] of datos) {
        contexto.fillStyle = '#64748b';
        contexto.font = 'bold 19px Arial';
        contexto.fillText(etiqueta, 80, posicionY);

        contexto.fillStyle = '#1e293b';
        contexto.font = 'bold 27px Arial';
        contexto.fillText(
          String(valor),
          80,
          posicionY + 37,
          680
        );

        posicionY += 90;
      }

      // Separador.
      contexto.strokeStyle = '#cbd5e1';
      contexto.lineWidth = 3;
      contexto.beginPath();
      contexto.moveTo(790, 190);
      contexto.lineTo(790, 625);
      contexto.stroke();

      // QR.
      const imagen = new Image();
      imagen.src = this.imagenQR;

      await imagen.decode();

      contexto.fillStyle = '#0f172a';
      contexto.textAlign = 'center';
      contexto.font = 'bold 25px Arial';
      contexto.fillText('CÓDIGO QR', 985, 220);

      contexto.drawImage(imagen, 825, 250, 320, 320);

      contexto.fillStyle = '#475569';
      contexto.font = '18px Arial';
      contexto.fillText(
        'Escanea para identificar al estudiante',
        985,
        610,
        360
      );

      // Pie de credencial.
      contexto.fillStyle = '#e0f2fe';
      contexto.fillRect(8, 650, 1184, 42);

      contexto.fillStyle = '#075985';
      contexto.font = 'bold 17px Arial';
      contexto.fillText(
        'SISTEMA DE CONTROL DE ACCESO ITSC',
        600,
        678
      );

      const enlace = document.createElement('a');

      enlace.href = canvas.toDataURL('image/png');
      enlace.download =
        `Credencial_${alumno.numero_control}.png`;

      enlace.click();

      this.mensaje = 'La credencial se descargó correctamente.';

    } catch (error) {
      console.error('Error al descargar la credencial:', error);
      this.error = 'No fue posible descargar la credencial.';
    } finally {
      this.descargandoCredencial = false;
    }
  }

  cerrarVistaQR(): void {
    this.alumnoSeleccionado = null;
    this.imagenQR = '';
  }

  private escaparHTML(valor: any): string {
    return String(valor ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  async imprimirTodos(): Promise<void> {
    if (!this.esNavegador || this.generandoTodos) return;

    if (this.alumnos.length === 0) {
      this.error = 'No hay estudiantes para generar las credenciales.';
      return;
    }

    const ventana = window.open('', '_blank');

    if (!ventana) {
      this.error =
        'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes.';
      return;
    }

    this.generandoTodos = true;
    this.error = '';
    this.mensaje = 'Generando credenciales. Espera un momento...';

    try {
      let tarjetas = '';

      for (const alumno of this.alumnos) {
        const numero = String(alumno.numero_control || '').trim();

        if (!numero) continue;

        const imagen = await QRCode.toDataURL(numero, {
          errorCorrectionLevel: 'M',
          type: 'image/png',
          width: 300,
          margin: 2
        });

        const nombre = this.escaparHTML(
          this.obtenerNombreCompleto(alumno)
        );

        const carrera = this.escaparHTML(
          this.obtenerCarrera(alumno) || 'No disponible'
        );

        const semestre = this.escaparHTML(
          this.obtenerSemestre(alumno)
        );

        const grupo = this.escaparHTML(
          this.obtenerGrupo(alumno)
        );

        tarjetas += `
          <article class="tarjeta">
            <header>
              <h3>INSTITUTO TECNOLÓGICO SUPERIOR DE CINTALAPA</h3>
              <p>CREDENCIAL DE IDENTIFICACIÓN ESTUDIANTIL</p>
            </header>

            <div class="contenido">
              <div class="datos">
                <strong class="nombre">${nombre}</strong>

                <p>
                  <b>Número de control:</b><br>
                  ${this.escaparHTML(numero)}
                </p>

                <p>
                  <b>Carrera:</b><br>
                  ${carrera}
                </p>

                <p>
                  <b>Semestre:</b><br>
                  ${semestre}
                </p>

                <p>
                  <b>Grupo:</b><br>
                  ${grupo}
                </p>
              </div>

              <div class="codigo">
                <img src="${imagen}" alt="Código QR">
                <strong>ESCANEAR QR</strong>
              </div>
            </div>

            <footer>SISTEMA DE CONTROL DE ACCESO ITSC</footer>
          </article>
        `;
      }

      const documento = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <title>Credenciales estudiantiles - ITSC</title>

          <style>
            * {
              box-sizing: border-box;
            }

            body {
              font-family: Arial, sans-serif;
              margin: 12px;
              color: #172554;
            }

            h1 {
              text-align: center;
              font-size: 20px;
              margin-bottom: 20px;
            }

            .contenedor {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 15px;
            }

            .tarjeta {
              border: 2px solid #cbd5e1;
              border-radius: 12px;
              overflow: hidden;
              break-inside: avoid;
              page-break-inside: avoid;
              min-height: 250px;
            }

            .tarjeta header {
              background: #082f49;
              color: white;
              text-align: center;
              padding: 10px;
            }

            .tarjeta header h3 {
              font-size: 11px;
              margin: 0 0 5px;
            }

            .tarjeta header p {
              font-size: 9px;
              margin: 0;
            }

            .contenido {
              display: grid;
              grid-template-columns: 1fr 115px;
              gap: 8px;
              padding: 12px;
              align-items: center;
            }

            .datos {
              min-width: 0;
              overflow-wrap: anywhere;
            }

            .nombre {
              display: block;
              font-size: 12px;
              color: #075985;
              margin-bottom: 9px;
            }

            .datos p {
              font-size: 10px;
              margin: 6px 0;
              line-height: 1.3;
            }

            .codigo {
              text-align: center;
            }

            .codigo img {
              width: 105px;
              height: 105px;
            }

            .codigo strong {
              display: block;
              font-size: 9px;
              margin-top: 3px;
            }

            .tarjeta footer {
              background: #e0f2fe;
              color: #075985;
              text-align: center;
              font-size: 9px;
              font-weight: bold;
              padding: 7px;
            }

            @page {
              size: A4;
              margin: 8mm;
            }

            @media print {
              body {
                margin: 0;
              }

              .tarjeta {
                break-inside: avoid;
                page-break-inside: avoid;
              }
            }
          </style>
        </head>

        <body>
          <h1>CREDENCIALES DE ESTUDIANTES - ITSC</h1>

          <div class="contenedor">
            ${tarjetas}
          </div>

          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
        </html>
      `;

      ventana.document.open();
      ventana.document.write(documento);
      ventana.document.close();

      this.mensaje =
        `Se generaron las credenciales de ${this.alumnos.length} estudiantes.`;

    } catch (error) {
      console.error('Error al generar las credenciales:', error);

      ventana.close();

      this.error =
        'Ocurrió un error al generar las credenciales.';
    } finally {
      this.generandoTodos = false;
    }
  }
}