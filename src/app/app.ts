import { Component } from '@angular/core';
import { Play } from './play/play';

@Component({
  selector: 'app-root',
  imports: [Play],
  templateUrl: './app.html',
})
export class App {}
