import {
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, finalize, from, mergeMap, tap } from 'rxjs';
import {
  Assignment,
  AssignmentInventoryWrite,
  AssignmentsService,
  Option,
} from '../../services/assignments.service';

type ReferenceKey =
  | 'cityId'
  | 'nodeId'
  | 'cableId'
  | 'gcoId'
  | 'conduitId'
  | 'fiberColorId'
  | 'fiberTrayId'
  | 'ftPlexPortId'
  | 'statusId'
  | 'technologyId'
  | 'equipmentId'
  | 'equipmentPortId'
  | 'fiberTrayPiId'
  | 'fiberTrayPiPortId'
  | 'clientId';
interface ReferenceField {
  key: ReferenceKey;
  label: string;
  resource: string;
  parents: ReferenceKey[];
}
interface Choice {
  rows: Option[];
  page: number;
  more: boolean;
  busy: boolean;
  error: string;
  search: string;
}
const optionalId = [Validators.pattern(/^[1-9]\d*$/), Validators.max(2147483647)];
@Component({
  selector: 'app-assignment-inventory-editor',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './assignment-inventory-editor.html',
  styleUrl: './assignment-inventory-editor.scss',
})
export class AssignmentInventoryEditor {
  private readonly api = inject(AssignmentsService);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  readonly assignment = input.required<Assignment>();
  readonly saved = output<number>();
  readonly cancelled = output<void>();
  readonly busyChange = output<boolean>();
  readonly saving = signal(false);
  readonly error = signal('');
  @ViewChild('confirmation') confirmation!: ElementRef<HTMLDialogElement>;
  private pending: AssignmentInventoryWrite | null = null;
  private readonly versions: Partial<Record<ReferenceKey, number>> = {};
  readonly fields: ReferenceField[] = [
    { key: 'cityId', label: 'City', resource: 'Cities', parents: [] },
    { key: 'nodeId', label: 'Node', resource: 'Nodes', parents: ['cityId'] },
    { key: 'cableId', label: 'Cable', resource: 'Cables', parents: ['cityId', 'nodeId'] },
    { key: 'gcoId', label: 'GCO', resource: 'Gcos', parents: ['cityId', 'nodeId', 'cableId'] },
    {
      key: 'conduitId',
      label: 'Conduit',
      resource: 'Conduits',
      parents: ['cityId', 'nodeId', 'gcoId'],
    },
    { key: 'fiberColorId', label: 'Fiber color', resource: 'FiberColors', parents: ['conduitId'] },
    {
      key: 'fiberTrayId',
      label: 'FiberTray',
      resource: 'FiberTrays',
      parents: ['cityId', 'nodeId', 'gcoId'],
    },
    { key: 'ftPlexPortId', label: 'FT Plex port', resource: 'Ports', parents: ['fiberTrayId'] },
    { key: 'statusId', label: 'Status', resource: 'PortStatuses', parents: [] },
    { key: 'technologyId', label: 'Technology', resource: 'Technologies', parents: [] },
    {
      key: 'equipmentId',
      label: 'Equipment',
      resource: 'Equipment',
      parents: ['cityId', 'nodeId'],
    },
    {
      key: 'equipmentPortId',
      label: 'Equipment port',
      resource: 'EquipmentPorts',
      parents: ['equipmentId'],
    },
    {
      key: 'fiberTrayPiId',
      label: 'FiberTray PI',
      resource: 'FiberTraysPi',
      parents: ['cityId', 'nodeId'],
    },
    {
      key: 'fiberTrayPiPortId',
      label: 'FiberTray PI port',
      resource: 'PortsPi',
      parents: ['fiberTrayPiId'],
    },
    { key: 'clientId', label: 'Client', resource: 'Clients', parents: [] },
  ];
  readonly choices = signal<Partial<Record<ReferenceKey, Choice>>>({});
  readonly form = this.fb.nonNullable.group({
    deliveryId: ['', [Validators.required, ...optionalId]],
    docuOrder: ['', Validators.maxLength(50)],
    tpClient: ['', Validators.maxLength(30)],
    rack: [''],
    cityId: ['', optionalId],
    nodeId: ['', optionalId],
    cableId: ['', optionalId],
    gcoId: ['', optionalId],
    conduitId: ['', optionalId],
    fiberColorId: ['', optionalId],
    fiberTrayId: ['', optionalId],
    ftPlexPortId: ['', optionalId],
    statusId: ['', optionalId],
    technologyId: ['', optionalId],
    equipmentId: ['', optionalId],
    equipmentPortId: ['', optionalId],
    fiberTrayPiId: ['', optionalId],
    fiberTrayPiPortId: ['', optionalId],
    clientId: ['', optionalId],
  });
  constructor() {
    effect(() => {
      const record = this.assignment();
      untracked(() => {
        this.pending = null;
        this.error.set('');
        this.form.reset({
          deliveryId: record.deliveryId == null ? '' : String(record.deliveryId),
          docuOrder: (record.docuOrder === undefined ? record.workOrderId : record.docuOrder) ?? '',
          tpClient: record.tpClient ?? '',
          rack: record.rack ?? '',
          cityId: record.cityId == null ? '' : String(record.cityId),
          nodeId: record.nodeId == null ? '' : String(record.nodeId),
          cableId: record.cableId == null ? '' : String(record.cableId),
          gcoId: record.gcoId == null ? '' : String(record.gcoId),
          conduitId: record.conduitId == null ? '' : String(record.conduitId),
          fiberColorId: record.fiberColorId == null ? '' : String(record.fiberColorId),
          fiberTrayId: record.fiberTrayId == null ? '' : String(record.fiberTrayId),
          ftPlexPortId: record.ftPlexPortId == null ? '' : String(record.ftPlexPortId),
          statusId: record.statusId == null ? '' : String(record.statusId),
          technologyId: record.technologyId == null ? '' : String(record.technologyId),
          equipmentId: record.equipmentId == null ? '' : String(record.equipmentId),
          equipmentPortId: record.equipmentPortId == null ? '' : String(record.equipmentPortId),
          fiberTrayPiId: record.fiberTrayPiId == null ? '' : String(record.fiberTrayPiId),
          fiberTrayPiPortId:
            record.fiberTrayPiPortId == null ? '' : String(record.fiberTrayPiPortId),
          clientId: record.clientId == null ? '' : String(record.clientId),
        });
        this.refresh(this.fields);
      });
    });
  }
  private query(field: ReferenceField): Partial<AssignmentInventoryWrite> {
    const query: Partial<AssignmentInventoryWrite> = {};
    for (const key of field.parents) {
      const value = this.form.controls[key].value;
      if (value) query[key] = Number(value);
    }
    return query;
  }
  private request(field: ReferenceField, page = 1, search = '', scheduledVersion?: number) {
    if (scheduledVersion !== undefined && this.versions[field.key] !== scheduledVersion)
      return EMPTY;
    const version = scheduledVersion ?? (this.versions[field.key] ?? 0) + 1;
    this.versions[field.key] = version;
    this.choices.update((all) => ({
      ...all,
      [field.key]: { rows: [], page, more: false, busy: true, error: '', search },
    }));
    return this.api.inventoryOptions(field.resource, this.query(field), page, search).pipe(
      tap((rows) => {
        if (this.versions[field.key] === version)
          this.choices.update((all) => ({
            ...all,
            [field.key]: { rows, page, more: rows.length === 50, busy: false, error: '', search },
          }));
      }),
      catchError(() => {
        if (this.versions[field.key] === version)
          this.choices.update((all) => ({
            ...all,
            [field.key]: {
              rows: [],
              page,
              more: false,
              busy: false,
              error: 'Options could not be loaded. Your current value is preserved.',
              search,
            },
          }));
        return EMPTY;
      }),
    );
  }
  private refresh(fields: ReferenceField[]) {
    // Bound lookup concurrency; the saved values are available immediately.
    const queue = fields.map((field) => {
      const version = (this.versions[field.key] ?? 0) + 1;
      this.versions[field.key] = version;
      return { field, version };
    });
    from(queue)
      .pipe(
        mergeMap(({ field, version }) => this.request(field, 1, '', version), 4),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
  }
  loadOptions(field: ReferenceField, page = 1, search = '') {
    if (this.saving()) return;
    this.request(field, page, search).pipe(takeUntilDestroyed(this.destroy)).subscribe();
  }
  change(field: ReferenceField) {
    const changed = new Set<ReferenceKey>([field.key]);
    const affected: ReferenceField[] = [];
    for (const next of this.fields) {
      if (next.parents.some((key) => changed.has(key))) {
        changed.add(next.key);
        this.form.controls[next.key].reset('');
        affected.push(next);
      }
    }
    this.refresh(affected);
  }
  inPage(field: ReferenceField) {
    return (
      this.choices()[field.key]?.rows.some(
        (row) => String(row.id) === this.form.controls[field.key].value,
      ) ?? false
    );
  }
  selectedLabel(field: ReferenceField) {
    const record = this.assignment();
    const value = this.form.controls[field.key].value;
    const labels: Partial<Record<ReferenceKey, string | null | undefined>> = {
      cityId: record.cityName,
      nodeId: record.nodeName,
      clientId: record.clientName,
      gcoId: record.gcoName,
      fiberTrayId: record.fiberTrayName,
      conduitId: record.port?.conduitName,
      fiberColorId: record.port?.fiberColorName,
      statusId: record.port?.statusName,
      equipmentId: record.port?.equipmentName,
      ftPlexPortId: record.port?.portNumber == null ? null : String(record.port.portNumber),
    };
    return String(record[field.key] ?? '') === value && labels[field.key]
      ? `${labels[field.key]} (ID ${value})`
      : `ID ${value}`;
  }
  body(): AssignmentInventoryWrite {
    const value = this.form.getRawValue();
    const id = (raw: string | number | null) => (raw === '' || raw === null ? null : Number(raw));
    return {
      deliveryId: id(value.deliveryId),
      docuOrder: value.docuOrder || null,
      tpClient: value.tpClient || null,
      rack: value.rack || null,
      cityId: id(value.cityId),
      nodeId: id(value.nodeId),
      cableId: id(value.cableId),
      gcoId: id(value.gcoId),
      conduitId: id(value.conduitId),
      fiberColorId: id(value.fiberColorId),
      fiberTrayId: id(value.fiberTrayId),
      ftPlexPortId: id(value.ftPlexPortId),
      statusId: id(value.statusId),
      technologyId: id(value.technologyId),
      equipmentId: id(value.equipmentId),
      equipmentPortId: id(value.equipmentPortId),
      fiberTrayPiId: id(value.fiberTrayPiId),
      fiberTrayPiPortId: id(value.fiberTrayPiPortId),
      clientId: id(value.clientId),
    };
  }
  save() {
    if (this.saving()) return;
    this.pending = null;
    this.form.markAllAsTouched();
    this.error.set('');
    if (this.form.controls.deliveryId.hasError('required')) {
      this.error.set('A Delivery ID is required to update this assignment.');
      return;
    }
    if (this.form.invalid) {
      this.error.set('Review the highlighted fields. IDs must be positive whole numbers.');
      return;
    }
    if (this.fields.some((field) => this.assignment()[field.key] === undefined)) {
      this.error.set(
        'The server did not return all assignment fields. Reload the page before saving.',
      );
      return;
    }
    this.pending = this.body();
    this.confirmation.nativeElement.showModal();
  }
  confirmSave() {
    if (!this.pending || this.saving()) return;
    const body = this.pending;
    this.pending = null;
    this.saving.set(true);
    this.busyChange.emit(true);
    this.api
      .updateInventory(this.assignment().id, body)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.saving.set(false);
          this.busyChange.emit(false);
        }),
      )
      .subscribe({
        next: (id) => {
          this.saving.set(false);
          this.busyChange.emit(false);
          this.confirmation.nativeElement.close();
          this.saved.emit(id);
        },
        error: (e) => {
          this.confirmation.nativeElement.close();
          this.error.set(
            e?.status === 0
              ? 'Could not connect to the server. Your changes have not been cleared.'
              : e?.error?.message ||
                  'Could not update the assignment. Review its references and try again.',
          );
        },
      });
  }
  cancelSave() {
    if (this.saving()) return;
    this.pending = null;
    this.confirmation.nativeElement.close();
  }
}
