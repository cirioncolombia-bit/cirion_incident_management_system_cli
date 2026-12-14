import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import {
  Assignment,
  AssignmentInventoryWrite,
  AssignmentsService,
  Option,
} from '../../services/assignments.service';
import { AssignmentInventoryEditor } from './assignment-inventory-editor';

const body: AssignmentInventoryWrite = {
  deliveryId: 128,
  docuOrder: 'DKO-42',
  tpClient: 'TP-17',
  rack: 'Rack A',
  cityId: 1,
  nodeId: 2,
  cableId: 3,
  gcoId: 4,
  conduitId: 5,
  fiberColorId: 6,
  fiberTrayId: 7,
  ftPlexPortId: 8,
  statusId: 9,
  technologyId: 10,
  equipmentId: 11,
  equipmentPortId: 12,
  fiberTrayPiId: 13,
  fiberTrayPiPortId: 14,
  clientId: 15,
};
const record: Assignment = {
  ...body,
  id: 42,
  workOrderId: 'DKO-42',
  gcoId: 4,
  clientName: 'Client A',
  cityName: 'Bogotá',
  nodeName: 'Node A',
  gcoName: 'GCO A',
  fiberTrayName: 'Tray A',
  rowVersion: '',
  port: {
    id: 42,
    fiberTrayId: 7,
    fiberTrayName: 'Tray A',
    gcoId: 4,
    portNumber: 8,
    equipmentName: 'Equipment A',
    statusId: 9,
    statusName: 'Assigned',
    rowVersion: '',
  },
  createAt: '2026-11-01T12:00:00Z',
  updatedAt: null,
};
function setup(row = record) {
  const api = {
    inventoryOptions: vi.fn(
      (_resource: string, _filters: unknown, _page?: number, _search?: string) => of<Option[]>([]),
    ),
    updateInventory: vi.fn((_id: number, _body: AssignmentInventoryWrite) => of(42)),
  };
  TestBed.configureTestingModule({
    imports: [AssignmentInventoryEditor],
    providers: [{ provide: AssignmentsService, useValue: api }],
  });
  const fixture = TestBed.createComponent(AssignmentInventoryEditor);
  fixture.componentRef.setInput('assignment', row);
  fixture.detectChanges();
  const component = fixture.componentInstance;
  component.confirmation.nativeElement.showModal = vi.fn();
  component.confirmation.nativeElement.close = vi.fn();
  return { api, fixture, component, element: fixture.nativeElement as HTMLElement };
}
describe('Assignment inventory editor', () => {
  for (const deliveryId of [null, 128]) {
    it(`loads every saved field and updates by assignment ID with Delivery ${deliveryId}`, () => {
      const { component, api, element } = setup({ ...record, deliveryId });
      expect(component.form.controls.deliveryId.value).toBe(deliveryId === null ? '' : '128');
      expect(component.body()).toEqual({ ...body, deliveryId });
      expect(element.textContent).toContain('Assignment #42');
      expect(element.querySelectorAll('select')).toHaveLength(15);
      expect(element.textContent).not.toContain('Look up');
      component.save();
      expect(api.updateInventory).not.toHaveBeenCalled();
      if (deliveryId === null) {
        component.confirmSave();
        expect(api.updateInventory).not.toHaveBeenCalled();
        expect(component.error()).toContain('Delivery ID is required');
        component.form.controls.deliveryId.setValue('128');
        component.save();
      }
      component.confirmSave();
      expect(api.updateInventory).toHaveBeenCalledExactlyOnceWith(42, body);
    });
  }
  for (const empty of ['', null]) {
    it(`blocks saving when Delivery ID is cleared to ${JSON.stringify(empty)}`, () => {
      const { component, api } = setup({ ...record, deliveryId: 128 });
      component.form.controls.deliveryId.setValue(empty as unknown as string);
      component.form.controls.rack.setValue('New rack');
      component.save(); component.confirmSave();
      expect(api.updateInventory).not.toHaveBeenCalled();
      expect(component.error()).toContain('Delivery ID is required');
      expect(component.form.controls.rack.value).toBe('New rack');
      expect(component.confirmation.nativeElement.showModal).not.toHaveBeenCalled();
    });
  }
  it('retains nullable fields and does not invent a port, status or equipment', () => {
    const empty = {
      ...body,
      ...Object.fromEntries(Object.keys(body).map((key) => [key, null])),
    } as AssignmentInventoryWrite;
    empty.deliveryId = 128;
    const { component, api } = setup({ ...record, ...empty, gcoId: null as unknown as number });
    component.save();
    component.confirmSave();
    expect(api.updateInventory).toHaveBeenCalledWith(42, empty);
  });
  it('preserves values when options are unavailable or the current item is outside the page', () => {
    const { component, api } = setup();
    api.inventoryOptions.mockReturnValueOnce(throwError(() => new Error('Offline')));
    component.loadOptions(component.fields[0]);
    expect(component.choices().cityId?.error).not.toBe('');
    expect(component.form.controls.cityId.value).toBe('1');
    expect(component.selectedLabel(component.fields[0])).toContain('Bogotá');
    component.save();
    component.confirmSave();
    expect(api.updateInventory).toHaveBeenCalledWith(42, body);
  });
  it('clears dependent references only after a user changes their parent and ignores stale choices', () => {
    const { component, api } = setup();
    const stale = new Subject<Option[]>();
    api.inventoryOptions.mockReturnValueOnce(stale);
    const node = component.fields.find((field) => field.key === 'nodeId')!;
    component.loadOptions(node);
    api.inventoryOptions.mockReturnValueOnce(of([{ id: 33, name: 'New node' }]));
    component.form.controls.cityId.setValue('99');
    component.change(component.fields[0]);
    stale.next([{ id: 2, name: 'Old node' }]);
    stale.complete();
    expect(component.form.controls.nodeId.value).toBe('');
    expect(component.form.controls.gcoId.value).toBe('');
    expect(component.form.controls.clientId.value).toBe('15');
    expect(component.form.controls.statusId.value).toBe('9');
    expect(component.choices().nodeId?.rows).toEqual([{ id: 33, name: 'New node' }]);
  });
  for (const value of ['0', '-1', '1.5', '2147483648']) {
    it(`rejects an invalid Delivery ID ${value}`, () => {
      const { component, api } = setup();
      component.form.controls.deliveryId.setValue(value);
      component.save();
      component.confirmSave();
      expect(api.updateInventory).not.toHaveBeenCalled();
      expect(component.error()).not.toBe('');
    });
  }
  it('refuses to replace omitted server fields with null', () => {
    const { component, api } = setup({ ...record, equipmentPortId: undefined });
    component.save();
    component.confirmSave();
    expect(api.updateInventory).not.toHaveBeenCalled();
    expect(component.error()).toContain('did not return all assignment fields');
  });
  it('cancels confirmation and retains unsaved changes after a failed save', () => {
    const { component, api } = setup();
    component.save();
    component.cancelSave();
    component.confirmSave();
    expect(api.updateInventory).not.toHaveBeenCalled();
    api.updateInventory.mockReturnValueOnce(
      throwError(() => ({ status: 400, error: { message: 'Invalid reference' } })),
    );
    component.form.controls.rack.setValue('New rack');
    component.save();
    component.confirmSave();
    expect(component.form.controls.rack.value).toBe('New rack');
    expect(component.error()).toBe('Invalid reference');
    expect(component.saving()).toBe(false);
  });
  it('releases the parent navigation guard before emitting the saved event', () => {
    const { component } = setup();
    const events: unknown[] = [];
    component.busyChange.subscribe((value) => events.push(value));
    component.saved.subscribe((id) => events.push(id));
    component.save();
    component.confirmSave();
    expect(events.slice(0, 3)).toEqual([true, false, 42]);
  });
});
