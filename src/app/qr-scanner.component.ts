
import {
  Component,
  ElementRef,
  EventEmitter,
  Inject,
  OnDestroy,
  Output,
  PLATFORM_ID,
  ViewChild,
  AfterViewInit
} from '@angular/core';

import { CommonModule, isPlatformBrowser } from '@angular/common';

import {
  BrowserMultiFormatReader,
  IScannerControls
} from '@zxing/browser';

import {
  BarcodeFormat,
  DecodeHintType
} from '@zxing/library';

@Component({
  selector: 'app-qr-scanner',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './qr-scanner.component.html',
  styleUrl: './qr-scanner.component.css'
})
export class QrScannerComponent implements AfterViewInit, OnDestroy {

  @ViewChild('videoElement')
  videoElement!: ElementRef<HTMLVideoElement>;

  @Output() codigoLeido = new EventEmitter<string>();
  @Output() cerrar = new EventEmitter<void>();

  private lector: BrowserMultiFormatReader;
  private controles?: IScannerControls;
  private esNavegador: boolean;
  private leyendo = false;

  cargando = false;
  error = '';

  constructor(@Inject(PLATFORM_ID) platformId: object) {

    this.esNavegador = isPlatformBrowser(platformId);

    // Formatos que podrá reconocer la cámara.
    const pistas = new Map();

    pistas.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.CODE_93,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.ITF,
      BarcodeFormat.CODABAR,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.PDF_417,
      BarcodeFormat.AZTEC
    ]);

    this.lector = new BrowserMultiFormatReader(pistas);
  }

  async ngAfterViewInit(): Promise<void> {
    await this.iniciarCamara();
  }

  async iniciarCamara(): Promise<void> {

    if (!this.esNavegador || !this.videoElement) {
      return;
    }

    if (this.controles) {
      return;
    }

    this.error = '';
    this.cargando = true;
    this.leyendo = false;

    try {

      const controles = await this.lector.decodeFromVideoDevice(
        undefined,
        this.videoElement.nativeElement,
        (resultado, error) => {

          // Cuando encuentra un QR o código de barras.
          if (resultado && !this.leyendo) {

            const codigo = resultado.getText().trim();

            if (!codigo) {
              return;
            }

            this.leyendo = true;

            console.log('Código detectado:', codigo);

            this.detenerCamara();

            this.codigoLeido.emit(codigo);
          }

        }
      );

      this.controles = controles;
      this.cargando = false;

    } catch (error: any) {

      this.cargando = false;

      if (error?.name === 'NotAllowedError') {
        this.error = 'Debes permitir el acceso a la cámara para escanear la credencial.';
      } else if (error?.name === 'NotFoundError') {
        this.error = 'No se encontró una cámara disponible en este dispositivo.';
      } else {
        this.error = 'No fue posible iniciar la cámara. Verifica que esté disponible y que el sitio use HTTPS o localhost.';
      }

      console.error('Error al iniciar el lector:', error);
    }
  }

  detenerCamara(): void {

    if (this.controles) {
      this.controles.stop();
      this.controles = undefined;
    }

    const video = this.videoElement?.nativeElement;

    if (video?.srcObject) {

      const stream = video.srcObject as MediaStream;

      stream.getTracks().forEach(track => track.stop());

      video.srcObject = null;
    }
  }

  cerrarEscaner(): void {

    this.detenerCamara();

    this.cerrar.emit();
  }

  ngOnDestroy(): void {

    this.detenerCamara();
  }
}
