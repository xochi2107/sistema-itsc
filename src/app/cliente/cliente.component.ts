import { Component } from '@angular/core';
@Component({
  selector: 'app-cliente',
  standalone: true,
  templateUrl: './cliente.component.html',
  styleUrl: './cliente.component.css'
})
export class ClienteComponent {
  moduloSeleccionado = 'inicio';
  seleccionarModulo(modulo: string): void {
    this.moduloSeleccionado = modulo;
  }
}