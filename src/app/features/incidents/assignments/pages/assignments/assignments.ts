import { AssignmentInventoryEditor } from '../../components/assignment-inventory-editor/assignment-inventory-editor';
import { Component, DestroyRef, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import {
  Assignment,
  AssignmentWrite,
  AssignmentListFilters,
  AssignmentsService,
  DeliveryLookup,
  Option,
  PortOption,
} from '../../services/assignments.service';
type LocationFilter = 'cityId' | 'nodeId' | 'gcoId' | 'fiberTrayId' | 'ftPlexPortId' | 'statusId';
interface FilterChoice {
  rows: Option[];
  page: number;
  more: boolean;
  loading: boolean;
  error: boolean;
}
@Component({
  selector: 'app-assignments',
  imports: [ReactiveFormsModule, DatePipe, AssignmentInventoryEditor],
  templateUrl: './assignments.html',
  styleUrl: './assignments.scss',
})
export class Assignments {
  private readonly api = inject(AssignmentsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  @ViewChild('saveConfirmation') saveConfirmation!: ElementRef<HTMLDialogElement>;
  readonly pendingSave = signal<{ id: number | null; body: AssignmentWrite } | null>(null);
  @ViewChild('confirmation') confirmation!: ElementRef<HTMLDialogElement>;
  readonly canRead = signal(false);
  readonly canWrite = signal(false);
  readonly checking = signal(true);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly lookupBusy = signal(false);
  readonly portsBusy = signal(false);
  readonly error = signal('');
  readonly lookupError = signal('');
  readonly portError = signal('');
  readonly notice = signal('');
  readonly mode = signal<'list' | 'form' | 'detail'>('list');
  readonly id = signal<number | null>(null);
  readonly rows = signal<Assignment[]>([]);
  readonly hasSearched = signal(false);
  readonly detail = signal<Assignment | null>(null);
  readonly delivery = signal<DeliveryLookup | null>(null);
  readonly statuses = signal<(Option & { requiresEquipment?: boolean })[]>([]);
  readonly equipmentOptions = signal<Option[]>([]);
  readonly equipmentMore = signal(false);
  private equipmentPage = 0;
  private equipmentRequest?: Subscription;
  readonly equipmentBusy = signal(false);
  readonly equipmentError = signal('');
  private equipmentVersion = 0;
  readonly fiberTrays = signal<Option[]>([]);
  readonly traysBusy = signal(false);
  readonly trayError = signal('');
  private traysVersion = 0;
  readonly statusFilter = this.fb.nonNullable.control('');
  readonly ports = signal<PortOption[]>([]);
  readonly selectedPort = signal<PortOption | null>(null);
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly total = signal(0);
  readonly portPage = signal(1);
  readonly portPages = signal(0);
  readonly selectedGco = signal<number | null>(null);
  private optionsLoading = false;
  private routeVersion = 0;
  private lookupVersion = 0;
  private portsVersion = 0;
  readonly filterFields = [
    { key: 'search', label: 'Search', type: 'search', max: 200 },
    { key: 'id', label: 'Assignment Id', type: 'number' },
    { key: 'deliveryId', label: 'Delivery Id', type: 'number' },
    { key: 'workOrderId', label: 'WorkOrder / DKO', type: 'text', max: 200 },
    { key: 'clientId', label: 'Client Id', type: 'number' },
    { key: 'clientName', label: 'Client name', type: 'text', max: 200 },
    { key: 'equipmentName', label: 'Equipment', type: 'text', max: 100 },
    { key: 'createdFrom', label: 'Created from', type: 'date' },
    { key: 'createdTo', label: 'Created to', type: 'date' },
    { key: 'updatedFrom', label: 'Updated from', type: 'date' },
    { key: 'updatedTo', label: 'Updated to', type: 'date' },
  ] as const;
  readonly locationFilters: { key: LocationFilter; label: string; resource: string }[] = [
    { key: 'cityId', label: 'City', resource: 'Cities' },
    { key: 'nodeId', label: 'Node', resource: 'Nodes' },
    { key: 'gcoId', label: 'GCO', resource: 'Gcos' },
    { key: 'fiberTrayId', label: 'FiberTray', resource: 'FiberTrays' },
    { key: 'ftPlexPortId', label: 'Port', resource: 'Ports' },
    { key: 'statusId', label: 'Port Status', resource: 'PortStatuses' },
  ];
  readonly filterChoices = signal<Partial<Record<LocationFilter, FilterChoice>>>({});
  readonly filterValidation = signal('');
  private readonly choiceVersions: Partial<Record<LocationFilter, number>> = {};
  private readonly previousChoices: Partial<Record<LocationFilter, string>> = {};
  private filterChoicesLoaded = false;
  private appliedFilters: AssignmentListFilters = {};
  private positiveId() {
    return ['', [Validators.pattern(/^[1-9]\d*$/), Validators.max(2147483647)]];
  }
  readonly filters = this.fb.nonNullable.group({
    search: ['', Validators.maxLength(200)],
    id: this.positiveId(),
    deliveryId: this.positiveId(),
    clientId: this.positiveId(),
    workOrderId: ['', Validators.maxLength(200)],
    clientName: ['', Validators.maxLength(200)],
    equipmentName: ['', Validators.maxLength(100)],
    cityId: [''],
    nodeId: [''],
    gcoId: [''],
    fiberTrayId: [''],
    ftPlexPortId: [''],
    statusId: [''],
    createdFrom: [''],
    createdTo: [''],
    updatedFrom: [''],
    updatedTo: [''],
  });
  refreshFilterChoices() {
    for (const field of this.locationFilters) this.loadFilterChoices(field.key);
  }
  loadFilterChoices(key: LocationFilter, append = false) {
    const old = this.filterChoices()[key];
    if (append && (!old?.more || old.loading)) return;
    const page = append ? old!.page + 1 : 1;
    const version = (this.choiceVersions[key] ?? 0) + 1;
    this.choiceVersions[key] = version;
    this.filterChoices.update((all) => ({
      ...all,
      [key]: { rows: append ? old!.rows : [], page, more: false, loading: true, error: false },
    }));
    const parents: AssignmentListFilters = {};
    const index = this.locationFilters.findIndex((f) => f.key === key);
    for (const field of this.locationFilters.slice(0, index))
      parents[field.key] = this.filters.controls[field.key].value;
    this.api
      .filterOptions(this.locationFilters[index].resource, parents, page)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (rows) => {
          if (this.choiceVersions[key] !== version) return;
          this.filterChoices.update((all) => ({
            ...all,
            [key]: {
              rows: append ? [...old!.rows, ...rows] : rows,
              page,
              more: rows.length === 100,
              loading: false,
              error: false,
            },
          }));
        },
        error: () => {
          if (this.choiceVersions[key] !== version) return;
          this.filterChoices.update((all) => ({
            ...all,
            [key]: {
              rows: append ? old!.rows : [],
              page: append ? old!.page : 0,
              more: !!old?.more,
              loading: false,
              error: true,
            },
          }));
        },
      });
  }
  locationFilterChanged(key: LocationFilter) {
    if (this.filters.controls[key].value === '__more__') {
      this.filters.controls[key].setValue(this.previousChoices[key] ?? '', { emitEvent: false });
      this.loadFilterChoices(key, true);
      return;
    }
    this.previousChoices[key] = this.filters.controls[key].value;
    const index = this.locationFilters.findIndex((f) => f.key === key);
    for (const field of this.locationFilters.slice(index + 1)) {
      this.filters.controls[field.key].setValue('');
      this.previousChoices[field.key] = '';
      this.loadFilterChoices(field.key);
    }
  }
  clearFilters() {
    this.filters.reset();
    this.filterValidation.set('');
    for (const field of this.locationFilters) this.previousChoices[field.key] = '';
    this.refreshFilterChoices();
    this.resetListState();
  }
  private resetListState() {
    this.hasSearched.set(false);
    this.rows.set([]);
    this.page.set(1);
    this.total.set(0);
    this.totalPages.set(0);
    this.appliedFilters = {};
    this.error.set('');
  }
  readonly form = this.fb.nonNullable.group({
    deliveryId: ['', [Validators.required, Validators.pattern(/^[1-9]\d*$/)]],
    gcoId: ['', Validators.required],
    fiberTrayId: ['', Validators.required],
    statusId: ['', Validators.required],
    equipmentId: [
      '',
      [
        Validators.pattern(/^[1-9]\d*$/),
        (control: { value: string }) =>
          this.equipmentRequired() && !control.value.trim() ? { required: true } : null,
      ],
    ],
  });
  readonly portFilter = this.fb.nonNullable.control('', Validators.maxLength(200));
  constructor() {
    this.form.controls.statusId.valueChanges
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        this.form.controls.equipmentId.updateValueAndValidity({ emitEvent: false });
      });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((p) => {
      this.routeVersion++;
      this.lookupVersion++;
      this.portsVersion++;
      this.lookupBusy.set(false);
      this.portsBusy.set(false);
      this.loading.set(false);
      this.error.set('');
      this.lookupError.set('');
      this.portError.set('');
      this.delivery.set(null);
      this.detail.set(null);
      this.selectedPort.set(null);
      this.ports.set([]);
      this.clearTrays();
      this.form.reset();
      const raw = p.get('id'),
        id = raw === null ? null : Number(raw);
      this.id.set(id);
      if (id !== null && (!Number.isSafeInteger(id) || id <= 0)) {
        this.error.set('The assignment ID is invalid.');
        this.mode.set('detail');
        return;
      }
      this.mode.set(
        p.has('new') ? 'form' : id !== null ? (p.has('edit') ? 'form' : 'detail') : 'list',
      );
      if (this.mode() === 'list') this.resetListState();
      if (this.canRead()) this.reload();
    });
    this.loadAccess();
  }
  private loadAccess() {
    this.api
      .me()
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.checking.set(false)),
      )
      .subscribe({
        next: (me) => {
          this.canRead.set(me.permissions.includes('assignments.read'));
          this.canWrite.set(me.permissions.includes('assignments.write'));
          if (this.canRead()) {
            this.reload();
          }
        },
        error: (e) => this.error.set(this.message(e)),
      });
  }
  loadOptions() {
    if (this.optionsLoading) return;
    this.optionsLoading = true;
    this.api
      .options()
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => (this.optionsLoading = false)),
      )
      .subscribe({
        next: (o) => {
          this.statuses.set(o.statuses);
          this.form.controls.equipmentId.updateValueAndValidity({ emitEvent: false });
        },
        error: (e) => this.error.set(this.message(e)),
      });
  }
  go(params: Params = {}) {
    if (!this.saving())
      void this.router
        .navigate([], { relativeTo: this.route, queryParams: params })
        .catch(() => this.error.set('Could not navigate to the requested page.'));
  }
  reload() {
    if (!this.canRead()) {
      this.loadAccess();
      return;
    }
    const id = this.id();
    if (id !== null && (!Number.isSafeInteger(id) || id <= 0)) return;
    this.error.set('');
    if (this.statuses().length === 0 && !(id !== null && this.mode() === 'form'))
      this.loadOptions();
    if (id !== null) this.loadDetail(id);
    else if (this.mode() === 'list') {
      if (!this.filterChoicesLoaded) {
        this.filterChoicesLoaded = true;
        this.refreshFilterChoices();
      }
      if (this.hasSearched()) this.loadList();
    } else if (this.delivery() && this.form.controls.gcoId.value) {
      this.selectedPort.set(null);
      this.form.patchValue({ statusId: '', equipmentId: '' });
      this.loadPorts();
    } else if (this.form.controls.deliveryId.valid) this.lookup();
  }
  loadList() {
    if (!this.canRead() || !this.hasSearched() || this.mode() !== 'list') return;
    if (!this.filterChoicesLoaded) {
      this.filterChoicesLoaded = true;
      this.refreshFilterChoices();
    }
    const v = this.routeVersion;
    this.loading.set(true);
    this.api
      .list(this.page(), this.appliedFilters.search ?? '', this.appliedFilters)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (v === this.routeVersion) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (p) => {
          if (v !== this.routeVersion) return;
          this.rows.set(p.rows);
          this.totalPages.set(p.totalPages);
          this.total.set(p.totalCount);
          if (p.totalPages > 0 && this.page() > p.totalPages) {
            this.page.set(p.totalPages);
            this.loadList();
          }
        },
        error: (e) => {
          if (v === this.routeVersion) this.error.set(this.message(e));
        },
      });
  }
  search() {
    if (this.loading() || !this.canRead() || this.mode() !== 'list') return;
    const filters = this.filters.getRawValue();
    if (
      this.filters.invalid ||
      (filters.createdFrom && filters.createdTo && filters.createdFrom > filters.createdTo) ||
      (filters.updatedFrom && filters.updatedTo && filters.updatedFrom > filters.updatedTo)
    ) {
      this.filterValidation.set(
        'Enter positive IDs and valid date ranges (start must not be after end).',
      );
      this.filters.markAllAsTouched();
      return;
    }
    this.filterValidation.set('');
    this.hasSearched.set(true);
    this.appliedFilters = { ...filters };
    this.page.set(1);
    this.error.set('');
    this.loadList();
  }
  paginate(n: number) {
    if (
      !this.hasSearched() ||
      this.loading() ||
      this.page() + n < 1 ||
      this.page() + n > this.totalPages()
    )
      return;
    this.page.update((p) => p + n);
    this.loadList();
  }
  private loadDetail(id: number) {
    const v = this.routeVersion;
    this.loading.set(true);
    this.api
      .detail(id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (v === this.routeVersion) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (a) => {
          if (v !== this.routeVersion) return;
          this.detail.set(a);
        },
        error: (e) => {
          if (v === this.routeVersion) this.error.set(this.message(e));
        },
      });
  }
  inventorySaved(id: number) {
    this.notice.set('Assignment updated successfully.');
    this.mode.set('detail');
    this.loadDetail(id);
    this.go({ id });
  }
  deliveryChanged() {
    this.lookupError.set('');
    this.lookupVersion++;
    this.portsVersion++;
    this.lookupBusy.set(false);
    this.portsBusy.set(false);
    this.delivery.set(null);
    this.selectedPort.set(null);
    this.ports.set([]);
    this.clearTrays();
    this.form.patchValue({ gcoId: '', fiberTrayId: '', statusId: '', equipmentId: '' });
  }
  lookup(existing?: Assignment) {
    if (this.saving() || this.form.controls.deliveryId.invalid) {
      this.form.controls.deliveryId.markAsTouched();
      return;
    }
    const id = Number(this.form.controls.deliveryId.value);
    if (!Number.isSafeInteger(id)) {
      this.lookupError.set('Enter a valid ID.');
      return;
    }
    this.deliveryChanged();
    const v = ++this.lookupVersion;
    this.lookupBusy.set(true);
    this.lookupError.set('');
    this.api
      .delivery(id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (v === this.lookupVersion) this.lookupBusy.set(false);
        }),
      )
      .subscribe({
        next: (d) => {
          if (v !== this.lookupVersion) return;
          this.delivery.set(d);
          if (existing && existing.deliveryId === d.id) {
            this.form.controls.gcoId.setValue(String(existing.gcoId));
            this.selectedGco.set(existing.gcoId);
            this.loadTrays(existing.port);
          }
        },
        error: (e) => {
          if (v === this.lookupVersion) this.lookupError.set(this.message(e));
        },
      });
  }
  private clearTrays() {
    this.clearEquipment();
    this.traysVersion++;
    this.traysBusy.set(false);
    this.fiberTrays.set([]);
    this.trayError.set('');
    this.statusFilter.reset();
  }
  private clearPorts() {
    this.form.controls.equipmentId.reset();
    this.portsVersion++;
    this.portsBusy.set(false);
    this.selectedPort.set(null);
    this.ports.set([]);
    this.portPages.set(0);
    this.portError.set('');
    this.form.patchValue({ statusId: '', equipmentId: '' });
    this.portPage.set(1);
  }
  loadTrays(existing?: PortOption) {
    const d = this.delivery(),
      gco = Number(this.form.controls.gcoId.value);
    if (!d || !gco) return;
    const v = ++this.traysVersion;
    this.traysBusy.set(true);
    this.trayError.set('');
    this.api
      .fiberTrays(d.id, gco)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (v === this.traysVersion) this.traysBusy.set(false);
        }),
      )
      .subscribe({
        next: (trays) => {
          if (v !== this.traysVersion) return;
          this.fiberTrays.set(trays);
          if (existing && trays.some((t) => t.id === existing.fiberTrayId)) {
            this.form.controls.fiberTrayId.setValue(String(existing.fiberTrayId));
            this.selectPort(existing);
            this.loadPorts();
          }
        },
        error: (e) => {
          if (v === this.traysVersion) this.trayError.set(this.message(e));
        },
      });
  }
  trayChanged() {
    this.clearPorts();
    this.statusFilter.reset();
    this.portFilter.reset();
    this.loadPorts();
  }
  statusChanged() {
    this.clearPorts();
    this.loadPorts();
  }
  gcoChanged() {
    this.clearTrays();
    this.clearPorts();
    this.form.controls.fiberTrayId.reset();
    this.selectedGco.set(Number(this.form.controls.gcoId.value) || null);
    this.portFilter.reset();
    if (this.selectedGco()) {
      this.loadTrays();
      this.loadEquipment();
    }
  }
  loadPorts() {
    const d = this.delivery(),
      gco = Number(this.form.controls.gcoId.value);
    const tray = Number(this.form.controls.fiberTrayId.value);
    if (!d || !gco || !tray) return;
    const v = ++this.portsVersion;
    this.portsBusy.set(true);
    this.portError.set('');
    this.api
      .ports(
        d.id,
        gco,
        this.portPage(),
        this.portFilter.value.trim(),
        tray,
        Number(this.statusFilter.value) || undefined,
      )
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (v === this.portsVersion) this.portsBusy.set(false);
        }),
      )
      .subscribe({
        next: (p) => {
          if (v !== this.portsVersion) return;
          this.ports.set(p.rows);
          this.portPages.set(p.totalPages);
        },
        error: (e) => {
          if (v === this.portsVersion) this.portError.set(this.message(e));
        },
      });
  }
  searchPorts() {
    if (this.portFilter.invalid) return;
    this.portPage.set(1);
    this.loadPorts();
  }
  paginatePorts(n: number) {
    this.portPage.update((p) => p + n);
    this.loadPorts();
  }
  private clearEquipment() {
    this.equipmentVersion++;
    this.equipmentRequest?.unsubscribe();
    this.form.controls.equipmentId.reset();
    this.equipmentBusy.set(false);
    this.equipmentOptions.set([]);
    this.equipmentMore.set(false);
    this.equipmentPage = 0;
    this.equipmentError.set('');
  }
  equipmentRequired() {
    return (
      this.statuses().find((s) => s.id === Number(this.form.controls.statusId.value))
        ?.requiresEquipment === true
    );
  }
  loadEquipment(append = false) {
    const delivery = this.delivery();
    const gcoId = Number(this.form.controls.gcoId.value);
    if (!delivery || !gcoId || (append && (this.equipmentBusy() || !this.equipmentMore()))) return;
    const page = append ? this.equipmentPage + 1 : 1;
    const version = ++this.equipmentVersion;
    this.equipmentRequest?.unsubscribe();
    this.equipmentBusy.set(true);
    this.equipmentError.set('');
    this.equipmentRequest = this.api
      .inventoryOptions(
        'Equipment',
        {
          cityId: delivery.cityId,
          nodeId: delivery.nodeId,
          gcoId,
        },
        page,
      )
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (version === this.equipmentVersion) this.equipmentBusy.set(false);
        }),
      )
      .subscribe({
        next: (rows) => {
          if (version !== this.equipmentVersion) return;
          this.equipmentOptions.set(append ? [...this.equipmentOptions(), ...rows] : rows);
          this.equipmentPage = page;
          this.equipmentMore.set(rows.length === 50);
        },
        error: () => {
          if (version === this.equipmentVersion)
            this.equipmentError.set('Equipment could not be loaded. Please try again.');
        },
      });
  }
  selectedEquipmentName(id: number | null) {
    return this.equipmentOptions().find((option) => option.id === id)?.name ?? 'No equipment';
  }
  portColor(description: string | null | undefined): string {
    const colors: Record<string, string> = {
      rojo: '#dc2626',
      red: '#dc2626',
      azul: '#2563eb',
      blue: '#2563eb',
      verde: '#16a34a',
      green: '#16a34a',
      amarillo: '#facc15',
      yellow: '#facc15',
      negro: '#111827',
      black: '#111827',
      blanco: '#ffffff',
      white: '#ffffff',
      naranja: '#f97316',
      anaranjado: '#f97316',
      orange: '#f97316',
      cafe: '#92400e',
      marron: '#92400e',
      brown: '#92400e',
      gris: '#9ca3af',
      gray: '#9ca3af',
      grey: '#9ca3af',
      violeta: '#7c3aed',
      morado: '#7c3aed',
      purple: '#7c3aed',
      violet: '#7c3aed',
      rosa: '#ec4899',
      rosado: '#ec4899',
      pink: '#ec4899',
      aqua: '#22d3ee',
      agua: '#22d3ee',
      cyan: '#22d3ee',
      turquesa: '#22d3ee',
    };
    const words =
      (description ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .match(/[a-z]+/g) ?? [];
    return words.map((word) => colors[word]).find(Boolean) ?? '#cbd5e1';
  }
  selectPort(port: PortOption) {
    this.selectedPort.set(port);
    this.form.patchValue({
      statusId: String(port.statusId),
      equipmentId: '',
    });
  }
  hasStatus(id: number) {
    return this.statuses().some((s) => s.id === id);
  }
  save() {
    if (
      this.saving() ||
      this.loading() ||
      this.lookupBusy() ||
      this.portsBusy() ||
      this.traysBusy() ||
      this.equipmentBusy() ||
      !this.canWrite()
    )
      return;
    this.form.markAllAsTouched();
    this.error.set('');
    if (this.form.controls.equipmentId.hasError('required')) {
      this.error.set('Equipment is required for an occupied port.');
      return;
    }
    const d = this.delivery(),
      port = this.selectedPort();
    const value = this.form.getRawValue();
    if (
      this.form.invalid ||
      !d ||
      d.id !== Number(value.deliveryId) ||
      !port ||
      port.gcoId !== Number(value.gcoId) ||
      port.fiberTrayId !== Number(value.fiberTrayId)
    ) {
      this.error.set(
        'Look up a Delivery and select a GCO, FiberTray, port and status before saving.',
      );
      return;
    }
    if (
      value.equipmentId &&
      !this.equipmentOptions().some((e) => e.id === Number(value.equipmentId))
    ) {
      this.error.set('Select an available equipment for this GCO.');
      return;
    }
    const body: AssignmentWrite = {
      deliveryId: d.id,
      portId: port.id,
      statusId: Number(value.statusId),
      equipmentId: Number(value.equipmentId) || null,
      cityId: d.cityId,
      nodeId: d.nodeId,
      gcoId: Number(value.gcoId),
      fiberTrayId: Number(value.fiberTrayId),
      portVersion: port.rowVersion,
    };
    if (this.id() !== null) {
      if (!this.detail()) return;
      body.rowVersion = this.detail()!.rowVersion;
    }
    this.pendingSave.set({ id: this.id(), body });
    this.saveConfirmation.nativeElement.showModal();
  }
  selectedGcoName() {
    return (
      this.delivery()?.gcos.find((g) => g.id === Number(this.form.controls.gcoId.value))?.name ?? ''
    );
  }
  statusName(id: number) {
    return this.statuses().find((s) => s.id === id)?.name ?? this.selectedPort()?.statusName ?? '';
  }
  cancelSave() {
    this.pendingSave.set(null);
    this.saveConfirmation.nativeElement.close();
  }
  confirmSave() {
    const pending = this.pendingSave();
    if (!pending || this.saving() || !this.canWrite()) return;
    this.pendingSave.set(null);
    this.saveConfirmation.nativeElement.close();
    this.saving.set(true);
    this.api
      .save(pending.id, pending.body)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (id) => {
          this.notice.set('The assignment was saved successfully.');
          void this.router
            .navigate([], { relativeTo: this.route, queryParams: { id } })
            .then((ok) => {
              if (!ok) {
                this.mode.set('detail');
                this.id.set(id);
                this.loadDetail(id);
              }
            })
            .catch(() => {
              this.mode.set('detail');
              this.id.set(id);
              this.loadDetail(id);
            });
        },
        error: (e) => this.error.set(this.message(e)),
      });
  }
  confirmDelete() {
    if (this.detail() && this.canWrite()) this.confirmation.nativeElement.showModal();
  }
  cancelDelete() {
    if (!this.saving()) this.confirmation.nativeElement.close();
  }
  deactivate() {
    const a = this.detail();
    if (!a || this.saving() || !this.canWrite()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deactivate(a.id, a.rowVersion)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.confirmation.nativeElement.close();
          this.notice.set('The assignment was deactivated successfully.');
          void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
        },
        error: (e) => this.error.set(this.message(e)),
      });
  }
  private message(e: unknown) {
    if (!(e instanceof HttpErrorResponse)) return 'The operation could not be completed.';
    if (e.status === 0) return 'Could not connect to the server.';
    if (e.status === 403) return 'You do not have permission to perform this operation.';
    if (e.status === 404) return 'The record was not found or is not available to your account.';
    if (e.status === 409)
      return 'The record changed or the equipment name is reserved. Refresh the information before trying again.';
    if (e.status === 400)
      return (
        e.error?.message ||
        Object.values(e.error?.errors ?? {})
          .flat()
          .join(' ') ||
        'Review the form information.'
      );
    return 'The operation could not be completed. Please try again.';
  }
}
