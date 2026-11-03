import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { obtenerApiUrl } from './api.config';

interface RegistroImportacion {
  fila: number;
  clave: string;
  valido: boolean;
  errores: string[];
  datos: Record<string, any>;
}

interface ResultadoVistaPrevia {
  mensaje: string;
  tipo: string;
  hoja: string;
  encabezados: string[];
  mapeoDetectado: Record<string, string>;
  carreras: Array<{
    id_carrera: number;
    nombre: string;
    clave: string;
  }>;
  totalFilas: number;
  validos: number;
  rechazados: number;
  errores: Array<{
    fila: number;
    clave: string;
    errores: string[];
  }>;
  registros: RegistroImportacion[];
}

@Component({
  selector: 'app-importacion-excel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="importacion-panel">
      <header class="importacion-hero">
        <div class="importacion-hero-contenido">
          <span class="importacion-etiqueta">ADMINISTRACIÓN DE PADRONES</span>
          <h2>Importación de Excel</h2>
          <p>Administra y actualiza los padrones institucionales desde un archivo Excel.</p>
          <div class="importacion-hero-detalles">
            <span><span class="detalle-punto"></span> Proceso guiado</span>
            <span><span class="detalle-punto"></span> Validación previa</span>
            <span><span class="detalle-punto"></span> Actualización segura</span>
          </div>
        </div>
        <div class="importacion-hero-icono" aria-hidden="true">
          <span>▦</span>
          <small>XLSX</small>
        </div>
      </header>

      <div class="importacion-aviso">
        <span class="aviso-icono" aria-hidden="true">i</span>
        <div>
          <strong>Antes de comenzar</strong>
          <p>Utiliza un archivo Excel con extensión .xlsx. El sistema revisará sus encabezados y mostrará una vista previa antes de modificar la base de datos.</p>
        </div>
      </div>

      <div class="importacion-configuracion">
        <div class="importacion-seccion-titulo">
          <span class="seccion-numero">01</span>
          <div>
            <h3>Configura la importación</h3>
            <p>Selecciona el padrón y el archivo que deseas procesar.</p>
          </div>
        </div>

        <div class="importacion-formulario">
          <div class="importacion-campo">
            <label for="tipoPadron">Tipo de padrón</label>
            <select id="tipoPadron" [(ngModel)]="tipo" (change)="limpiarVistaPrevia()">
              <option value="alumnos">Estudiantes</option>
              <option value="docentes">Docentes</option>
              <option value="administrativos">Administrativos</option>
            </select>
            <small>Indica a qué grupo pertenecen los registros.</small>
          </div>

          <div class="importacion-campo">
            <label for="archivoExcel">Archivo Excel</label>
            <div class="importacion-selector-archivo" [class.archivo-seleccionado]="archivo">
              <div class="archivo-icono" aria-hidden="true">XLS</div>
              <div class="archivo-descripcion">
                @if (archivo) {
                  <strong>{{ archivo.name }}</strong>
                  <small>Archivo seleccionado · {{ (archivo.size / 1024 / 1024).toFixed(2) }} MB</small>
                } @else {
                  <strong>Selecciona tu archivo Excel</strong>
                  <small>Formato .xlsx · Tamaño máximo 50 MB</small>
                }
              </div>
              <label class="archivo-boton" for="archivoExcel">Examinar</label>
              <input
                id="archivoExcel"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                (change)="seleccionarArchivo($event)">
            </div>
          </div>
        </div>

        <div class="importacion-acciones">
          <button
            type="button"
            class="importacion-btn-principal"
            [disabled]="!archivo || analizando || importando"
            (click)="generarVistaPrevia()">
            @if (analizando) {
              <span class="boton-spinner"></span> Analizando archivo...
            } @else {
              <span aria-hidden="true">⌕</span> Analizar Excel
            }
          </button>
          <button
            type="button"
            class="importacion-btn-secundario"
            [disabled]="analizando || importando"
            (click)="reiniciar()">
            Limpiar
          </button>
        </div>
      </div>

      @if (mensaje) {
        <div
          class="importacion-mensaje"
          [class.importacion-error]="tipoMensaje === 'error'"
          [class.importacion-exito]="tipoMensaje === 'exito'"
          [class.importacion-normal]="tipoMensaje === 'normal'"
          role="status">
          <span class="mensaje-icono" aria-hidden="true">
            @if (tipoMensaje === 'error') { ! } @else if (tipoMensaje === 'exito') { ✓ } @else { i }
          </span>
          <span>{{ mensaje }}</span>
        </div>
      }

      @if (resultado) {
        <div class="importacion-resultados">
          <div class="importacion-seccion-titulo">
            <span class="seccion-numero">02</span>
            <div>
              <h3>Revisa la vista previa</h3>
              <p>Hoja detectada: <strong>{{ resultado.hoja }}</strong>. Verifica los datos antes de confirmar.</p>
            </div>
          </div>

          <div class="importacion-resumen">
            <div class="importacion-indicador">
              <span class="indicador-icono">▤</span>
              <div><small>Filas encontradas</small><strong>{{ resultado.totalFilas }}</strong></div>
            </div>
            <div class="importacion-indicador indicador-validos">
              <span class="indicador-icono">✓</span>
              <div><small>Filas válidas</small><strong>{{ resultado.validos }}</strong></div>
            </div>
            <div class="importacion-indicador indicador-errores">
              <span class="indicador-icono">!</span>
              <div><small>Filas rechazadas</small><strong>{{ resultado.rechazados }}</strong></div>
            </div>
          </div>

          <div class="importacion-bloque">
            <h4>Columnas detectadas</h4>
            @if (clavesDetectadas.length > 0) {
              <div class="importacion-lista-columnas">
                @for (campo of clavesDetectadas; track campo) {
                  <div class="importacion-columna reconocida">
                    <span class="columna-check">✓</span>
                    <div><strong>{{ campo }}</strong><small>{{ resultado.mapeoDetectado[campo] }}</small></div>
                  </div>
                }
              </div>
            } @else {
              <p class="importacion-texto-secundario">No se reconocieron encabezados automáticamente.</p>
            }

            @if (columnasNoReconocidas.length > 0) {
              <div class="importacion-no-reconocidas">
                <strong>Columnas no reconocidas</strong>
                <div class="importacion-etiquetas">
                  @for (columna of columnasNoReconocidas; track $index) {
                    <span>{{ columna }}</span>
                  }
                </div>
                <small>Estas columnas no se utilizarán para guardar información.</small>
              </div>
            }
          </div>

          @if (resultado.carreras.length > 0 && tipo === 'alumnos') {
            <div class="importacion-bloque">
              <h4>Carreras disponibles en el sistema</h4>
              <div class="importacion-etiquetas">
                @for (carrera of resultado.carreras; track carrera.id_carrera) {
                  <span>{{ carrera.nombre }} ({{ carrera.clave }})</span>
                }
              </div>
            </div>
          }

          <div class="importacion-tabla-contenedor">
            <div class="tabla-encabezado">
              <div>
                <h4>Registros analizados</h4>
                <p>Consulta el estado de cada fila del archivo.</p>
              </div>
              <span class="tabla-contador">{{ resultado.registros.length }} registros</span>
            </div>
            <div class="importacion-tabla-scroll">
              <table class="importacion-tabla">
                <thead>
                  <tr><th>Fila</th><th>Identificador</th><th>Estado</th><th>Observaciones</th></tr>
                </thead>
                <tbody>
                  @for (registro of resultado.registros; track registro.fila) {
                    <tr>
                      <td class="celda-fila">{{ registro.fila }}</td>
                      <td>{{ registro.clave || 'Sin identificador' }}</td>
                      <td>
                        @if (registro.valido) {
                          <span class="estado-valido"><span>✓</span> Válido</span>
                        } @else {
                          <span class="estado-rechazado"><span>!</span> Revisar</span>
                        }
                      </td>
                      <td>
                        @if (registro.errores.length > 0) {
                          {{ registro.errores.join('; ') }}
                        } @else {
                          <span class="sin-errores">Sin errores</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          @if (resultado.rechazados > 0) {
            <div class="importacion-advertencia">
              <strong>Se requiere revisar el archivo.</strong>
              <p>Hay registros con errores. Corrige el Excel y vuelve a analizarlo. No se permitirá confirmar mientras existan filas rechazadas.</p>
            </div>
          }

          <div class="importacion-confirmar-zona">
            <div>
              <strong>¿Todo está correcto?</strong>
              <p>Confirma para guardar los registros en la base de datos.</p>
            </div>
            <button
              type="button"
              class="importacion-btn-confirmar"
              [disabled]="importando || analizando || resultado.validos === 0 || resultado.rechazados > 0"
              (click)="confirmarImportacion()">
              @if (importando) {
                <span class="boton-spinner"></span> Importando registros...
              } @else {
                ✓ Confirmar importación
              }
            </button>
          </div>

          <p class="importacion-nota">La confirmación agregará registros nuevos y actualizará los existentes según su número de control o número de empleado. No eliminará los registros que no aparezcan en el archivo.</p>
        </div>
      }

      @if (confirmacion) {
        <div class="importacion-confirmacion">
          <div class="confirmacion-cabecera">
            <span class="confirmacion-check">✓</span>
            <div><h3>Importación finalizada</h3><p>{{ confirmacion.mensaje }}</p></div>
          </div>
          <div class="importacion-resumen">
            <div class="importacion-indicador indicador-validos">
              <span class="indicador-icono">+</span>
              <div><small>Insertados</small><strong>{{ confirmacion.insertados || 0 }}</strong></div>
            </div>
            <div class="importacion-indicador">
              <span class="indicador-icono">↻</span>
              <div><small>Actualizados</small><strong>{{ confirmacion.actualizados || 0 }}</strong></div>
            </div>
            <div class="importacion-indicador indicador-errores">
              <span class="indicador-icono">!</span>
              <div><small>Rechazados</small><strong>{{ confirmacion.rechazados || 0 }}</strong></div>
            </div>
          </div>
          <button type="button" class="importacion-btn-secundario" (click)="reiniciar()">Realizar otra importación</button>
        </div>
      }
    </section>
  `,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    * { box-sizing: border-box; }

    .importacion-panel {
      --azul: #123b5d;
      --azul-oscuro: #0b2942;
      --azul-claro: #eaf3fa;
      --turquesa: #0f766e;
      --texto: #1e293b;
      --muted: #64748b;
      background: #fff;
      border: 1px solid #dce5ed;
      border-radius: 18px;
      padding: 26px;
      color: var(--texto);
      box-shadow: 0 8px 28px rgba(15, 39, 61, .07);
      overflow: hidden;
    }

    .importacion-hero {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      padding: 27px 30px;
      margin: -26px -26px 24px;
      color: #fff;
      background: linear-gradient(115deg, #0b2942 0%, #124d70 58%, #167b82 100%);
      border-radius: 17px 17px 0 0;
    }
    .importacion-hero-contenido { min-width: 0; }
    .importacion-etiqueta {
      display: inline-block;
      color: #a9dce2;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 1.6px;
      margin-bottom: 9px;
    }
    .importacion-hero h2 { margin: 0 0 8px; font-size: clamp(23px, 3vw, 30px); line-height: 1.2; color: #fff; }
    .importacion-hero p { margin: 0; max-width: 650px; color: #d8e8f1; font-size: 14px; line-height: 1.6; }
    .importacion-hero-detalles { display: flex; flex-wrap: wrap; gap: 17px; margin-top: 18px; }
    .importacion-hero-detalles span { display: inline-flex; align-items: center; gap: 7px; color: #e4f1f5; font-size: 11px; }
    .detalle-punto { width: 6px; height: 6px; border-radius: 50%; background: #75d2c6; }
    .importacion-hero-icono {
      flex: 0 0 86px; width: 86px; height: 86px; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 1px;
      border: 1px solid rgba(255,255,255,.25); border-radius: 20px;
      background: rgba(255,255,255,.12); color: #fff;
    }
    .importacion-hero-icono span { font-size: 43px; line-height: 1; }
    .importacion-hero-icono small { font-size: 9px; font-weight: 800; letter-spacing: 2px; color: #c9e8e8; }

    .importacion-aviso { display: flex; gap: 12px; align-items: flex-start; padding: 15px 17px; margin-bottom: 26px; border: 1px solid #cfe2f2; border-radius: 12px; background: #f2f8fc; color: #254b68; }
    .aviso-icono { flex: 0 0 22px; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; background: #d8eaf7; color: #18547a; font-weight: 800; font-size: 13px; }
    .importacion-aviso strong { display: block; margin-bottom: 3px; font-size: 13px; }
    .importacion-aviso p { margin: 0; font-size: 12px; line-height: 1.55; color: #49677e; }

    .importacion-seccion-titulo { display: flex; align-items: flex-start; gap: 13px; margin-bottom: 19px; }
    .seccion-numero { flex: 0 0 34px; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; background: #eaf2f8; color: #174c70; font-size: 12px; font-weight: 800; }
    .importacion-seccion-titulo h3 { margin: 0 0 4px; color: #153c5a; font-size: 17px; }
    .importacion-seccion-titulo p { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }

    .importacion-formulario { display: grid; grid-template-columns: minmax(190px, .8fr) minmax(280px, 1.5fr); gap: 18px; }
    .importacion-campo { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .importacion-campo label:not(.archivo-boton) { color: #334155; font-size: 12px; font-weight: 750; }
    .importacion-campo select { width: 100%; min-height: 47px; padding: 0 13px; border: 1px solid #cbd7e1; border-radius: 10px; background: #fff; color: #24384a; font: inherit; font-size: 13px; outline: none; }
    .importacion-campo select:focus, .importacion-selector-archivo:focus-within { border-color: #3981a7; box-shadow: 0 0 0 3px rgba(57,129,167,.12); }
    .importacion-campo > small { color: #8492a0; font-size: 11px; }
    .importacion-selector-archivo { min-height: 70px; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px dashed #a9bfce; border-radius: 11px; background: #fbfdff; transition: border-color .2s, background .2s; }
    .importacion-selector-archivo.archivo-seleccionado { border-style: solid; border-color: #9bcfc3; background: #f5fbf9; }
    .archivo-icono { flex: 0 0 39px; width: 39px; height: 43px; display: grid; place-items: center; border-radius: 7px; background: #e4f3ec; color: #18734e; font-size: 10px; font-weight: 900; }
    .archivo-descripcion { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .archivo-descripcion strong { overflow-wrap: anywhere; color: #263f51; font-size: 12px; }
    .archivo-descripcion small { color: #7a8995; font-size: 10px; }
    .archivo-boton { flex: 0 0 auto; padding: 9px 12px; border: 1px solid #c8d8e3; border-radius: 8px; background: #fff; color: #174c70; font-size: 11px; font-weight: 800; cursor: pointer; }
    .archivo-boton:hover { background: #edf5fa; }
    .importacion-selector-archivo input[type="file"] { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

    .importacion-acciones { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
    .importacion-acciones button, .importacion-confirmacion button, .importacion-confirmar-zona button { min-height: 42px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 17px; border: 0; border-radius: 9px; font-size: 12px; font-weight: 800; cursor: pointer; transition: transform .15s, filter .15s, box-shadow .15s; }
    .importacion-acciones button:not(:disabled):hover, .importacion-confirmacion button:hover, .importacion-confirmar-zona button:not(:disabled):hover { transform: translateY(-1px); filter: brightness(1.04); }
    .importacion-acciones button:disabled, .importacion-confirmar-zona button:disabled { opacity: .48; cursor: not-allowed; }
    .importacion-btn-principal { background: #125579; color: #fff; box-shadow: 0 4px 10px rgba(18,85,121,.15); }
    .importacion-btn-secundario { background: #edf2f6; color: #42566a; border: 1px solid #dbe4eb !important; }
    .boton-spinner { width: 13px; height: 13px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; animation: girar .7s linear infinite; }
    @keyframes girar { to { transform: rotate(360deg); } }

    .importacion-mensaje { display: flex; align-items: center; gap: 10px; padding: 12px 14px; margin-top: 18px; border: 1px solid transparent; border-radius: 10px; font-size: 12px; line-height: 1.5; }
    .mensaje-icono { flex: 0 0 21px; width: 21px; height: 21px; display: grid; place-items: center; border-radius: 50%; background: rgba(255,255,255,.7); font-weight: 900; }
    .importacion-normal { background: #eff6fb; border-color: #d8e8f3; color: #315b78; }
    .importacion-error { background: #fff2f1; border-color: #f4d2cf; color: #a43d36; }
    .importacion-exito { background: #effaf5; border-color: #ccebdc; color: #176b4c; }

    .importacion-resultados { margin-top: 30px; padding-top: 25px; border-top: 1px solid #e5edf2; }
    .importacion-resumen { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; margin: 20px 0 24px; }
    .importacion-indicador { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 15px; border: 1px solid #e1e9ef; border-radius: 12px; background: #f8fafc; }
    .indicador-icono { flex: 0 0 35px; width: 35px; height: 35px; display: grid; place-items: center; border-radius: 10px; background: #e8eef4; color: #35566f; font-size: 17px; font-weight: 800; }
    .importacion-indicador div { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .importacion-indicador small { color: #718096; font-size: 10px; }
    .importacion-indicador strong { color: #183d59; font-size: 23px; line-height: 1; }
    .indicador-validos { border-color: #d4eadf; background: #f5fbf7; }
    .indicador-validos .indicador-icono { background: #e0f2e8; color: #18734e; }
    .indicador-validos strong { color: #18734e; }
    .indicador-errores { border-color: #f1dddd; background: #fff8f7; }
    .indicador-errores .indicador-icono { background: #fce8e6; color: #b4433b; }
    .indicador-errores strong { color: #b4433b; }

    .importacion-bloque { margin: 22px 0; }
    .importacion-bloque h4, .tabla-encabezado h4 { margin: 0 0 12px; color: #1b405d; font-size: 14px; }
    .importacion-texto-secundario { color: var(--muted); font-size: 12px; }
    .importacion-lista-columnas, .importacion-etiquetas { display: flex; flex-wrap: wrap; gap: 8px; }
    .importacion-columna { display: flex; align-items: center; gap: 9px; padding: 9px 11px; border: 1px solid #d5e9dd; border-radius: 9px; background: #f5fbf7; }
    .columna-check { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: #dff2e6; color: #18734e; font-size: 11px; font-weight: 900; }
    .importacion-columna strong, .importacion-columna small { display: block; }
    .importacion-columna strong { color: #28513e; font-size: 11px; }
    .importacion-columna small { margin-top: 3px; color: #72877b; font-size: 10px; }
    .importacion-no-reconocidas { margin-top: 15px; padding: 13px; border: 1px solid #f1dfc6; border-radius: 10px; background: #fffaf3; color: #8a5724; }
    .importacion-no-reconocidas > strong { font-size: 12px; }
    .importacion-etiquetas { margin: 10px 0; }
    .importacion-etiquetas span { padding: 6px 10px; border: 1px solid #e0e7ed; border-radius: 20px; background: #f2f5f8; color: #526273; font-size: 10px; }
    .importacion-no-reconocidas small { color: #9a754c; font-size: 10px; }

    .importacion-tabla-contenedor { margin-top: 26px; border: 1px solid #e1e8ee; border-radius: 12px; overflow: hidden; }
    .tabla-encabezado { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 17px 12px; background: #fbfcfd; }
    .tabla-encabezado h4 { margin: 0 0 4px; }
    .tabla-encabezado p { margin: 0; color: #7a8995; font-size: 11px; }
    .tabla-contador { flex: 0 0 auto; padding: 6px 9px; border-radius: 20px; background: #edf3f7; color: #526b7e; font-size: 10px; font-weight: 800; }
    .importacion-tabla-scroll { overflow-x: auto; }
    .importacion-tabla { width: 100%; border-collapse: collapse; font-size: 11px; }
    .importacion-tabla th, .importacion-tabla td { padding: 12px 14px; text-align: left; border-top: 1px solid #edf1f4; vertical-align: top; }
    .importacion-tabla th { background: #f3f7fa; color: #536a7c; font-size: 10px; font-weight: 800; white-space: nowrap; }
    .importacion-tabla tbody tr:hover { background: #fafcfd; }
    .celda-fila { color: #81909c; font-variant-numeric: tabular-nums; }
    .estado-valido, .estado-rechazado { display: inline-flex; align-items: center; gap: 5px; padding: 5px 8px; border-radius: 20px; font-size: 10px; font-weight: 800; white-space: nowrap; }
    .estado-valido { background: #e7f6ed; color: #19734d; }
    .estado-rechazado { background: #fff0ee; color: #ad4139; }
    .sin-errores { color: #82918b; }
    .importacion-advertencia { margin-top: 18px; padding: 14px 16px; border: 1px solid #f0d7b7; border-radius: 10px; background: #fff8ee; color: #92551d; }
    .importacion-advertencia strong { font-size: 12px; }
    .importacion-advertencia p { margin: 4px 0 0; font-size: 11px; line-height: 1.5; }

    .importacion-confirmar-zona { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-top: 22px; padding: 17px; border: 1px solid #d8e8e4; border-radius: 12px; background: #f5faf8; }
    .importacion-confirmar-zona strong { display: block; margin-bottom: 4px; color: #1d4d42; font-size: 12px; }
    .importacion-confirmar-zona p { margin: 0; color: #6c837c; font-size: 11px; }
    .importacion-btn-confirmar { flex: 0 0 auto; background: #0f766e; color: #fff; box-shadow: 0 4px 10px rgba(15,118,110,.14); }
    .importacion-nota { margin: 13px 2px 0; color: #7b8994; font-size: 10px; line-height: 1.6; }

    .importacion-confirmacion { margin-top: 26px; padding: 20px; border: 1px solid #d4eade; border-radius: 13px; background: #f7fcf8; }
    .confirmacion-cabecera { display: flex; align-items: center; gap: 12px; }
    .confirmacion-check { flex: 0 0 36px; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: #dff3e6; color: #18734e; font-size: 18px; font-weight: 900; }
    .confirmacion-cabecera h3 { margin: 0 0 4px; color: #176b4c; font-size: 17px; }
    .confirmacion-cabecera p { margin: 0; color: #5d786b; font-size: 12px; line-height: 1.5; }
    .importacion-confirmacion .importacion-resumen { margin: 18px 0; }

    @media (max-width: 760px) {
      .importacion-panel { padding: 18px; border-radius: 14px; }
      .importacion-hero { margin: -18px -18px 20px; padding: 22px 19px; }
      .importacion-hero-icono { flex-basis: 64px; width: 64px; height: 64px; border-radius: 15px; }
      .importacion-hero-icono span { font-size: 32px; }
      .importacion-formulario { grid-template-columns: 1fr; }
      .importacion-confirmar-zona { align-items: stretch; flex-direction: column; }
      .importacion-btn-confirmar { width: 100%; }
    }
    @media (max-width: 520px) {
      .importacion-hero { gap: 12px; }
      .importacion-hero-icono { display: none; }
      .importacion-hero-detalles { gap: 9px 13px; }
      .importacion-resumen { grid-template-columns: 1fr; }
      .importacion-acciones button { flex: 1 1 auto; }
      .archivo-boton { padding: 8px; }
      .tabla-encabezado { align-items: flex-start; flex-direction: column; }
    }
  `]
})
export class ImportacionExcelComponent {

  private readonly API_URL = obtenerApiUrl();

  tipo: 'alumnos' | 'docentes' | 'administrativos' = 'alumnos';

  archivo: File | null = null;

  resultado: ResultadoVistaPrevia | null = null;

  confirmacion: any = null;

  mensaje = '';

  tipoMensaje: 'normal' | 'error' | 'exito' = 'normal';

  analizando = false;

  importando = false;

  constructor(private http: HttpClient) {}

  get clavesDetectadas(): string[] {
    return this.resultado
      ? Object.keys(this.resultado.mapeoDetectado || {})
      : [];
  }

  get columnasNoReconocidas(): string[] {
    if (!this.resultado) return [];

    const reconocidas = Object.values(
      this.resultado.mapeoDetectado || {}
    ).map(x => String(x).toLowerCase());

    return (this.resultado.encabezados || []).filter(
      encabezado =>
        !reconocidas.includes(String(encabezado).toLowerCase())
    );
  }

  seleccionarArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] || null;

    this.limpiarVistaPrevia();

    if (!archivo) {
      this.archivo = null;
      return;
    }

    if (!archivo.name.toLowerCase().endsWith('.xlsx')) {
      this.archivo = null;
      input.value = '';
      this.mostrarMensaje(
        'Selecciona un archivo de Excel con extensión .xlsx.',
        'error'
      );
      return;
    }

    if (archivo.size > 10 * 1024 * 1024) {
      this.archivo = null;
      input.value = '';
      this.mostrarMensaje(
        'El archivo supera el límite permitido de 10 MB.',
        'error'
      );
      return;
    }

    this.archivo = archivo;
  }

  generarVistaPrevia(): void {
    if (!this.archivo) {
      this.mostrarMensaje('Selecciona un archivo Excel.', 'error');
      return;
    }

    const datos = this.crearFormulario();

    this.analizando = true;
    this.resultado = null;
    this.confirmacion = null;
    this.mostrarMensaje('Analizando el archivo Excel...', 'normal');

    this.http.post<ResultadoVistaPrevia>(
      `${this.API_URL}/administracion/importaciones/vista-previa`,
      datos,
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        this.analizando = false;
        this.resultado = respuesta;

        this.mostrarMensaje(
          respuesta.mensaje ||
          'Vista previa generada correctamente.',
          'exito'
        );
      },
      error: error => {
        this.analizando = false;
        console.error('Error en vista previa:', error);

        this.mostrarMensaje(
          error.error?.mensaje ||
          'No se pudo analizar el archivo. Verifica el formato y la conexión.',
          'error'
        );
      }
    });
  }

  confirmarImportacion(): void {
    if (!this.archivo || !this.resultado) {
      this.mostrarMensaje(
        'Primero debes analizar el archivo.',
        'error'
      );
      return;
    }

    if (
      this.resultado.validos <= 0 ||
      this.resultado.rechazados > 0
    ) {
      this.mostrarMensaje(
        'Corrige los registros rechazados antes de importar.',
        'error'
      );
      return;
    }

    const aceptar = window.confirm(
      `Se procesarán ${this.resultado.validos} registros de ${this.tipo}. ` +
      'Los existentes se actualizarán y los nuevos se agregarán. ' +
      'No se eliminarán registros. ¿Deseas continuar?'
    );

    if (!aceptar) return;

    this.importando = true;
    this.mostrarMensaje(
      'Guardando registros en la base de datos...',
      'normal'
    );

    this.http.post<any>(
      `${this.API_URL}/administracion/importaciones/confirmar`,
      this.crearFormulario(this.resultado.hoja),
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        this.importando = false;
        this.confirmacion = respuesta;
        this.resultado = null;

        this.mostrarMensaje(
          respuesta.mensaje || 'Importación completada.',
          'exito'
        );
      },
      error: error => {
        this.importando = false;
        console.error('Error al confirmar importación:', error);

        this.mostrarMensaje(
          error.error?.mensaje ||
          'No se pudo completar la importación. No se confirmaron los cambios.',
          'error'
        );
      }
    });
  }

  private crearFormulario(hoja = ''): FormData {
    const datos = new FormData();

    if (this.archivo) {
      datos.append('archivo', this.archivo);
    }

    datos.append('tipo', this.tipo);

    if (hoja) {
      datos.append('hoja', hoja);
    }

    datos.append('mapeo', '{}');
    datos.append('equivalenciasCarreras', '{}');

    return datos;
  }

  private mostrarMensaje(
    mensaje: string,
    tipo: 'normal' | 'error' | 'exito'
  ): void {
    this.mensaje = mensaje;
    this.tipoMensaje = tipo;
  }

  limpiarVistaPrevia(): void {
    this.resultado = null;
    this.confirmacion = null;
    this.mensaje = '';
    this.tipoMensaje = 'normal';
  }

  reiniciar(): void {
    this.archivo = null;
    this.resultado = null;
    this.confirmacion = null;
    this.mensaje = '';
    this.tipoMensaje = 'normal';

    const input = document.getElementById(
      'archivoExcel'
    ) as HTMLInputElement | null;

    if (input) input.value = '';
  }
}