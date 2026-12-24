// SPDX-License-Identifier: MIT
import { mount } from 'svelte';
import '@plaidgrid/dom/plaidgrid.css';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
