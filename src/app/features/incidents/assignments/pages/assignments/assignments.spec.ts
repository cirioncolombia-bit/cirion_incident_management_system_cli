import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { vi } from 'vitest';
import { Assignments } from './assignments';
import { AssignmentsService, DeliveryLookup, PortOption } from '../../services/assignments.service';
const delivery: DeliveryLookup = {
  id: 128,
  workOrderId: 'DKO-42',
  clientName: 'Cliente',
  buildingSite: 'Sede',
  address: 'Dirección',
  cityId: 1,
  cityName: 'Bogotá',
  nodeId: 2,
  nodeName: 'SUBA',
  gcos: [{ id: 3, name: 'GCO 3' }],
};
const port: PortOption = {
  id: 10,
  fiberTrayId: 4,
  fiberTrayName: 'FIBER TRAY 156',
  gcoId: 3,
  portNumber: 2,
  equipmentName: null,
  statusId: 5,
  statusName: 'Disponible',
  rowVersion: 'AAAAAAAAAAE=',
};
describe('Assignments workflow', () => {
  function setup(permissions = ['assignments.read', 'assignments.write']) {
    const params = new Subject<ReturnType<typeof convertToParamMap>>();
    const api = {
      me: vi.fn(() => of({ permissions })),
      options: vi.fn(() =>
        of({
          statuses: [
            { id: 5, name: 'Disponible' },
            { id: 6, name: 'En uso', requiresEquipment: false },
            { id: 7, name: 'OCUPADO', requiresEquipment: true },
          ],
        }),
      ),
      filterOptions: vi.fn(() => of([])),
      list: vi.fn(() => of({ rows: [], totalCount: 0, totalPages: 0, page: 1 })),
      equipment: vi.fn(() =>
        of({ rows: [{ id: 12, name: 'Equipment A' }], page: 1, totalPages: 1, totalCount: 1 }),
      ),
      detail: vi.fn(),
      inventoryOptions: vi.fn(() => of([{ id: 12, name: 'Equipment A' }])),
      updateInventory: vi.fn(() => of(7)),
      delivery: vi.fn(() => of(delivery)),
      fiberTrays: vi.fn(() =>
        of([
          { id: 4, name: 'FIBER TRAY 156' },
          { id: 8, name: 'FIBER TRAY 157' },
        ]),
      ),
      ports: vi.fn(() => of({ rows: [port], totalPages: 1, page: 1, totalCount: 1 })),
      save: vi.fn(() => of(7)),
      deactivate: vi.fn(() => of<void>(void 0)),
    };
    const router = { navigate: vi.fn(() => Promise.resolve(true)) };
    TestBed.configureTestingModule({
      imports: [Assignments],
      providers: [
        { provide: AssignmentsService, useValue: api },
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: Router, useValue: router },
      ],
    });
    const fixture = TestBed.createComponent(Assignments);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.saveConfirmation.nativeElement.showModal = vi.fn();
    component.saveConfirmation.nativeElement.close = vi.fn();
    component.confirmation.nativeElement.showModal = vi.fn();
    component.confirmation.nativeElement.close = vi.fn();
    return { component, fixture, api, params, router };
  }
  function choose(component: Assignments) {
    component.form.controls.deliveryId.setValue('128');
    component.lookup();
    component.form.controls.gcoId.setValue('3');
    component.gcoChanged();
    component.form.controls.fiberTrayId.setValue('4');
    component.trayChanged();
    component.selectPort(port);
  }
  it('does not fetch assignments on entry, refresh, clear or returning to the list until Search', () => {
    const { component, api, fixture, params } = setup();
    expect(api.list).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.assignment-table')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('click Search to load assignments');
    component.reload();
    component.clearFilters();
    expect(api.list).not.toHaveBeenCalled();
    component.search();
    fixture.detectChanges();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('No assignments to display.');
    params.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(component.hasSearched()).toBe(false);
    expect(fixture.nativeElement.querySelector('.assignment-table')).toBeNull();
    component.search();
    expect(api.list).toHaveBeenCalledTimes(2);
  });
  function listRow() {
    return {
      id: 7,
      deliveryId: 128,
      workOrderId: 'DOCU-42',
      clientName: 'Cliente',
      cityName: 'Bogotá',
      nodeName: 'SUBA',
      gcoId: 3,
      gcoName: 'GCO 3',
      fiberTrayName: 'FIBER TRAY 156',
      port,
      createAt: '2026-11-19T12:00:00Z',
      updatedAt: null,
      rowVersion: 'AQ==',
    };
  }
  it('renders desktop columns and navigates from the same eye and pencil actions as Delivery', () => {
    const { component, fixture, router } = setup();
    component.hasSearched.set(true);
    component.rows.set([listRow()]);
    fixture.detectChanges();
    const table: HTMLTableElement = fixture.nativeElement.querySelector('.assignment-table');
    expect(table.querySelectorAll('thead th')).toHaveLength(14);
    expect(
      Array.from(table.querySelectorAll('thead th'))
        .slice(0, 4)
        .map((e) => e.textContent?.trim()),
    ).toEqual(['Actions', 'Delivery Id', 'WorkOrder / DKO', 'Id']);
    expect(table.querySelector('.assignment-table__delivery')?.textContent).toBe('Delivery Id');
    expect(table.querySelector('tbody .assignment-table__delivery')?.textContent?.trim()).toBe(
      '128',
    );
    expect(table.querySelector('tbody .assignment-table__workorder')?.textContent?.trim()).toBe(
      'DOCU-42',
    );
    expect(table.textContent).toContain('Bogotá');
    expect(table.textContent).toContain('No equipment');
    expect(table.textContent).toContain('No updates');
    (
      table.querySelector('[aria-label="View details for assignment 7"]') as HTMLButtonElement
    ).click();
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { id: 7 } }),
    );
    (table.querySelector('[aria-label="Edit assignment 7"]') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { id: 7, edit: 1 } }),
    );
  });
  it('keeps mobile card details and permits readonly users to view but not edit', () => {
    const { component, fixture, router } = setup(['assignments.read']);
    component.hasSearched.set(true);
    component.rows.set([{ ...listRow(), workOrderId: null, clientName: null }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[title="Edit assignment"]')).toBeNull();
    const card: HTMLElement = fixture.nativeElement.querySelector('.assignment-card');
    expect(card.textContent).toContain('No WorkOrder / DKO');
    expect(card.textContent).toContain('No client information');
    expect(card.querySelectorAll('dl > div')).toHaveLength(7);
    card.querySelector<HTMLButtonElement>('button')!.click();
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { id: 7 } }),
    );
  });
  it('shows WorkOrder even without a Delivery link and keeps mobile identifiers separate', () => {
    const { component, fixture } = setup();
    component.hasSearched.set(true);
    component.rows.set([{ ...listRow(), deliveryId: null }]);
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.assignment-card');
    expect(card.querySelector('header')?.textContent).toContain('DOCU-42');
    expect(card.querySelector('dl')?.textContent).toContain('Delivery Id');
    expect(card.querySelector('dl')?.textContent).toContain('Not linked');
    expect(
      fixture.nativeElement.querySelector('tbody .assignment-table__delivery').textContent.trim(),
    ).toBe('Not linked');
    expect(
      fixture.nativeElement.querySelector('tbody .assignment-table__workorder').textContent.trim(),
    ).toBe('DOCU-42');
  });
  it('filters GCO by city without requiring a node and clears dependent selections', () => {
    const { component, api } = setup();
    component.filters.patchValue({
      cityId: '1',
      nodeId: '2',
      gcoId: '3',
      fiberTrayId: '4',
      ftPlexPortId: '5',
      statusId: '6',
    });
    component.locationFilterChanged('cityId');
    expect(component.filters.controls.nodeId.value).toBe('');
    expect(component.filters.controls.gcoId.value).toBe('');
    expect(component.filters.controls.statusId.value).toBe('');
    expect(api.filterOptions).toHaveBeenCalledWith('Gcos', { cityId: '1', nodeId: '' }, 1);
    component.filters.controls.nodeId.setValue('2');
    component.locationFilterChanged('nodeId');
    expect(api.filterOptions).toHaveBeenCalledWith(
      'FiberTrays',
      { cityId: '1', nodeId: '2', gcoId: '' },
      1,
    );
  });
  it('ignores stale option responses after changing the city again', () => {
    const { component, api } = setup();
    const old = new Subject<any[]>(),
      current = new Subject<any[]>();
    api.filterOptions.mockImplementation(((resource: string, filters: any) =>
      resource === 'Nodes' ? (filters.cityId === '1' ? old : current) : of([])) as any);
    component.filters.controls.cityId.setValue('1');
    component.locationFilterChanged('cityId');
    component.filters.controls.cityId.setValue('2');
    component.locationFilterChanged('cityId');
    current.next([{ id: 22, name: 'Cali node' }]);
    old.next([{ id: 11, name: 'Bogotá node' }]);
    expect(component.filterChoices().nodeId?.rows).toEqual([{ id: 22, name: 'Cali node' }]);
  });
  it('keeps applied filters during pagination and clears all fields on reset', () => {
    const { component, api } = setup();
    api.list.mockReturnValue(of({ rows: [], page: 1, totalCount: 14, totalPages: 2 }));
    component.filters.patchValue({ cityId: '1', workOrderId: 'DKO-42', createdFrom: '2026-11-01' });
    component.search();
    component.filters.controls.workOrderId.setValue('unapplied');
    component.paginate(1);
    expect(api.list).toHaveBeenLastCalledWith(
      2,
      '',
      expect.objectContaining({ cityId: '1', workOrderId: 'DKO-42', createdFrom: '2026-11-01' }),
    );
    component.clearFilters();
    expect(component.page()).toBe(1);
    expect(Object.values(component.filters.getRawValue()).every((v) => v === '')).toBe(true);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(component.hasSearched()).toBe(false);
    expect(component.rows()).toEqual([]);
  });
  it('loads additional dropdown pages without changing the selected city', () => {
    const { component, api } = setup();
    api.filterOptions.mockImplementation(((resource: string, _: any, page: number) =>
      of(
        resource === 'Cities'
          ? page === 1
            ? Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: 'City ' + i }))
            : [{ id: 101, name: 'City 101' }]
          : [],
      )) as any);
    component.loadFilterChoices('cityId');
    component.filters.controls.cityId.setValue('1');
    component.locationFilterChanged('cityId');
    component.filters.controls.cityId.setValue('__more__');
    component.locationFilterChanged('cityId');
    expect(component.filters.controls.cityId.value).toBe('1');
    expect(component.filterChoices().cityId?.rows.length).toBe(101);
    expect(component.filterChoices().cityId?.more).toBe(false);
  });
  it('rejects invalid IDs and reversed dates without requesting results', () => {
    const { component, api } = setup();
    api.list.mockClear();
    component.filters.patchValue({ createdFrom: '2026-11-20', createdTo: '2026-11-01' });
    component.search();
    expect(api.list).not.toHaveBeenCalled();
    expect(component.filterValidation()).toBeTruthy();
    component.filters.reset();
    component.filters.controls.id.setValue('0');
    component.search();
    expect(api.list).not.toHaveBeenCalled();
  });
  it('recognizes catalog colors with numbers, accents and different casing', () => {
    const { component } = setup();
    expect(component.portColor('01 ROJO')).toBe('#dc2626');
    expect(component.portColor('02AZUL')).toBe('#2563eb');
    expect(component.portColor(' Marrón ')).toBe('#92400e');
    expect(component.portColor('WHITE')).toBe('#ffffff');
    expect(component.portColor('Unknown')).toBe('#cbd5e1');
    expect(component.portColor(null)).toBe('#cbd5e1');
  });
  it('does not load assignments without permission', () => {
    const { api, component } = setup([]);
    expect(component.canRead()).toBe(false);
    expect(api.list).not.toHaveBeenCalled();
  });
  it('fills Delivery data and limits GCO options to server response', () => {
    const { component, api } = setup();
    component.form.controls.deliveryId.setValue('128');
    component.lookup();
    expect(api.delivery).toHaveBeenCalledWith(128);
    expect(component.delivery()?.nodeName).toBe('SUBA');
    expect(component.delivery()?.gcos.map((g) => g.id)).toEqual([3]);
  });
  it('queries ports only after selecting a GCO and FiberTray', () => {
    const { component, api } = setup();
    component.form.controls.deliveryId.setValue('128');
    component.lookup();
    expect(api.ports).not.toHaveBeenCalled();
    component.form.controls.gcoId.setValue('3');
    component.gcoChanged();
    expect(api.fiberTrays).toHaveBeenCalledWith(128, 3);
    expect(api.ports).not.toHaveBeenCalled();
    component.form.controls.fiberTrayId.setValue('4');
    component.trayChanged();
    expect(api.ports).toHaveBeenCalledWith(128, 3, 1, '', 4, undefined);
  });
  it('clears port and equipment when the Delivery or GCO changes', () => {
    const { component } = setup();
    choose(component);
    component.form.controls.equipmentId.setValue('12');
    component.gcoChanged();
    expect(component.selectedPort()).toBeNull();
    expect(component.form.controls.equipmentId.value).toBe('');
    component.deliveryChanged();
    expect(component.delivery()).toBeNull();
  });
  it('requires equipment for occupied ports before confirmation, and removes that requirement for other states', () => {
    const { component, api } = setup();
    choose(component);
    component.form.patchValue({ statusId: '7', equipmentId: '' });
    component.save();
    expect(component.form.controls.equipmentId.hasError('required')).toBe(true);
    expect(component.saveConfirmation.nativeElement.showModal).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
    component.form.controls.equipmentId.setValue('12');
    component.save();
    component.confirmSave();
    expect(api.save).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ statusId: 7, equipmentId: 12 }),
    );
    component.form.patchValue({ statusId: '5', equipmentId: '' });
    expect(component.form.controls.equipmentId.valid).toBe(true);
  });
  it('loads GCO equipment once, independently of the selected FiberTray', () => {
    const { component, api } = setup();
    choose(component);
    expect(api.inventoryOptions).toHaveBeenCalledWith(
      'Equipment',
      { cityId: 1, nodeId: 2, gcoId: 3 },
      1,
    );
    expect(api.inventoryOptions).toHaveBeenCalledTimes(1);
    component.form.controls.equipmentId.setValue('12');
    component.form.controls.fiberTrayId.setValue('8');
    component.trayChanged();
    expect(component.equipmentOptions()).toEqual([{ id: 12, name: 'Equipment A' }]);
    expect(api.inventoryOptions).toHaveBeenCalledTimes(1);
  });
  it('cancels obsolete equipment requests when the GCO changes', () => {
    const { component, api } = setup();
    const pending = new Subject<{ id: number; name: string }[]>();
    api.inventoryOptions.mockReturnValue(pending);
    choose(component);
    expect(pending.observed).toBe(true);
    component.form.controls.gcoId.setValue('');
    component.gcoChanged();
    expect(pending.observed).toBe(false);
    pending.next([{ id: 99, name: 'Old equipment' }]);
    expect(component.equipmentOptions()).toEqual([]);
    expect(component.equipmentBusy()).toBe(false);
  });
  it('renders a native equipment dropdown and saves its selected ID', () => {
    const { component, fixture, params, api } = setup();
    params.next(convertToParamMap({ new: '1' }));
    choose(component);
    fixture.detectChanges();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#assignment-equipment');
    expect(select.tagName).toBe('SELECT');
    expect(select.options[1].textContent?.trim()).toBe('Equipment A');
    select.value = '12';
    select.dispatchEvent(new Event('change'));
    component.save();
    component.confirmSave();
    expect(api.save).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ equipmentId: 12, gcoId: 3 }),
    );
  });
  it('loads additional equipment pages and keeps the selected equipment', () => {
    const { component, api } = setup();
    api.inventoryOptions.mockReturnValue(
      of(Array.from({ length: 50 }, (_, i) => ({ id: i + 1, name: 'Equipment ' + i }))),
    );
    choose(component);
    component.form.controls.equipmentId.setValue('12');
    api.inventoryOptions.mockReturnValue(of([{ id: 51, name: 'Equipment 51' }]));
    component.loadEquipment(true);
    expect(component.equipmentOptions()).toHaveLength(51);
    expect(component.form.controls.equipmentId.value).toBe('12');
    expect(component.equipmentMore()).toBe(false);
  });
  it('shows an error and retries equipment loading', () => {
    const { component, api } = setup();
    api.inventoryOptions.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    choose(component);
    expect(component.equipmentError()).toBeTruthy();
    api.inventoryOptions.mockReturnValue(of([{ id: 12, name: 'Equipment A' }]));
    component.loadEquipment();
    expect(component.equipmentError()).toBe('');
    expect(component.equipmentOptions()).toHaveLength(1);
  });
  it('requires confirmation and cancels without sending a request', () => {
    const { component, api } = setup();
    choose(component);
    component.save();
    expect(component.saveConfirmation.nativeElement.showModal).toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
    component.cancelSave();
    component.confirmSave();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('rejects saving without consulting and selecting a port', () => {
    const { component, api } = setup();
    component.save();
    expect(api.save).not.toHaveBeenCalled();
    expect(component.error()).not.toBe('');
  });
  it('sends the selected port and version with requested status and equipment', () => {
    const { component, api } = setup();
    choose(component);
    component.form.patchValue({ statusId: '6', equipmentId: '12' });
    component.save();
    component.confirmSave();
    expect(api.save).toHaveBeenCalledWith(null, {
      deliveryId: 128,
      portId: 10,
      statusId: 6,
      equipmentId: 12,
      cityId: 1,
      nodeId: 2,
      gcoId: 3,
      fiberTrayId: 4,
      portVersion: port.rowVersion,
    });
  });
  it('does not send equipment when its name is blank', () => {
    const { component, api } = setup();
    choose(component);
    component.save();
    component.confirmSave();
    expect(api.save).toHaveBeenCalledWith(null, expect.objectContaining({ equipmentId: null }));
  });
  it('prevents duplicate saves while the first request is pending', () => {
    const { component, api } = setup();
    choose(component);
    api.save.mockReturnValue(new Subject<number>());
    component.save();
    component.confirmSave();
    component.confirmSave();
    expect(api.save).toHaveBeenCalledTimes(1);
  });
  it('keeps the form on a concurrency error', () => {
    const { component, api } = setup();
    choose(component);
    api.save.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.save();
    component.confirmSave();
    expect(component.selectedPort()?.id).toBe(10);
    expect(component.error()).toContain('changed');
  });
  it('ignores stale Delivery lookup responses', () => {
    const { component, api } = setup();
    const pending = new Subject<DeliveryLookup>();
    api.delivery.mockReturnValue(pending);
    component.form.controls.deliveryId.setValue('128');
    component.lookup();
    component.deliveryChanged();
    component.form.controls.deliveryId.setValue('129');
    pending.next(delivery);
    pending.complete();
    expect(component.delivery()).toBeNull();
    expect(component.lookupBusy()).toBe(false);
  });
  it('filters by state before pagination and clears the previous port', () => {
    const { component, api } = setup();
    choose(component);
    component.portPage.set(3);
    component.statusFilter.setValue('6');
    component.statusChanged();
    expect(component.selectedPort()).toBeNull();
    expect(api.ports).toHaveBeenLastCalledWith(128, 3, 1, '', 4, 6);
    component.statusFilter.setValue('');
    component.statusChanged();
    expect(api.ports).toHaveBeenLastCalledWith(128, 3, 1, '', 4, undefined);
  });
  it('clears downstream filters when the FiberTray or GCO changes', () => {
    const { component } = setup();
    choose(component);
    component.statusFilter.setValue('6');
    component.form.controls.fiberTrayId.setValue('8');
    component.trayChanged();
    expect(component.selectedPort()).toBeNull();
    expect(component.statusFilter.value).toBe('');
    component.gcoChanged();
    expect(component.form.controls.fiberTrayId.value).toBe('');
  });
  it('ignores a stale FiberTray response after changing Delivery', () => {
    const { component, api } = setup();
    const pending = new Subject<{ id: number; name: string }[]>();
    api.fiberTrays.mockReturnValue(pending);
    component.form.controls.deliveryId.setValue('128');
    component.lookup();
    component.form.controls.gcoId.setValue('3');
    component.gcoChanged();
    component.deliveryChanged();
    pending.next([{ id: 4, name: 'Old tray' }]);
    pending.complete();
    expect(component.fiberTrays()).toEqual([]);
    expect(component.traysBusy()).toBe(false);
  });
  for (const deliveryId of [null, 128]) {
    it(`opens the editor by assignment ID without a Delivery lookup (${deliveryId})`, () => {
      const { api, params, fixture } = setup();
      api.detail.mockReturnValue(
        of({
          ...listRow(),
          id: 42,
          deliveryId,
          cityId: 1,
          nodeId: 2,
          cableId: null,
          conduitId: null,
          fiberColorId: null,
          fiberTrayId: 4,
          ftPlexPortId: 10,
          statusId: 5,
          technologyId: null,
          equipmentId: null,
          equipmentPortId: null,
          fiberTrayPiId: null,
          fiberTrayPiPortId: null,
          clientId: null,
          docuOrder: 'DOCU-42',
          tpClient: 'TP',
          rack: 'A',
        }),
      );
      params.next(convertToParamMap({ id: '42', edit: '1' }));
      fixture.detectChanges();
      expect(api.detail).toHaveBeenCalledWith(42);
      expect(api.delivery).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('app-assignment-inventory-editor')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('input[formcontrolname="deliveryId"]').value).toBe(
        deliveryId === null ? '' : '128',
      );
      expect(fixture.nativeElement.querySelector('input[formcontrolname="docuOrder"]').value).toBe(
        'DOCU-42',
      );
      expect(
        fixture.nativeElement.querySelector('app-assignment-inventory-editor').textContent,
      ).not.toContain('Look up');
    });
  }
  it('restores the selected FiberTray and port when editing', () => {
    const { component } = setup();
    component.form.controls.deliveryId.setValue('128');
    component.lookup({ id: 7, deliveryId: 128, gcoId: 3, port } as any);
    expect(component.form.controls.fiberTrayId.value).toBe('4');
    expect(component.selectedPort()?.id).toBe(10);
  });
  it('does not allow a readonly user to save', () => {
    const { component, api } = setup(['assignments.read']);
    choose(component);
    component.save();
    expect(api.save).not.toHaveBeenCalled();
  });
});
