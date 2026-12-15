import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map } from 'rxjs';
import { environment } from '../../../../../environments/environment';
export interface AssignmentListFilters {
  search?: string;
  id?: string | number;
  deliveryId?: string | number;
  workOrderId?: string;
  clientId?: string | number;
  clientName?: string;
  cityId?: string | number;
  nodeId?: string | number;
  gcoId?: string | number;
  fiberTrayId?: string | number;
  ftPlexPortId?: string | number;
  statusId?: string | number;
  equipmentName?: string;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
}
export interface Option {
  id: number;
  name: string;
}
export interface DeliveryLookup {
  id: number;
  workOrderId: string;
  clientName: string;
  buildingSite: string;
  address: string;
  cityId: number;
  cityName: string;
  nodeId: number;
  nodeName: string;
  gcos: Option[];
}
export interface PortOption {
  id: number;
  fiberTrayId: number;
  fiberTrayName: string;
  gcoId: number;
  portNumber: number;
  equipmentName: string | null;
  conduitName?: string | null;
  fiberColorName?: string | null;
  statusId: number;
  statusName: string;
  rowVersion: string;
}
export interface Assignment {
  cityId?: number | null;
  nodeId?: number | null;
  cableId?: number | null;
  conduitId?: number | null;
  fiberColorId?: number | null;
  fiberTrayId?: number | null;
  ftPlexPortId?: number | null;
  statusId?: number | null;
  technologyId?: number | null;
  equipmentId?: number | null;
  equipmentPortId?: number | null;
  fiberTrayPiId?: number | null;
  fiberTrayPiPortId?: number | null;
  clientId?: number | null;
  docuOrder?: string | null;
  tpClient?: string | null;
  rack?: string | null;
  id: number;
  deliveryId: number | null;
  workOrderId: string | null;
  clientName: string | null;
  cityName: string;
  nodeName: string;
  gcoId: number;
  gcoName: string;
  fiberTrayName: string;
  port: PortOption;
  createAt: string;
  updatedAt: string | null;
  rowVersion: string;
}
export interface Page<T> {
  rows: T[];
  page: number;
  totalPages: number;
  totalCount: number;
}
export interface AssignmentWrite {
  deliveryId: number;
  portId: number;
  statusId: number;
  equipmentId: number | null;
  cityId: number;
  nodeId: number;
  gcoId: number;
  fiberTrayId: number;
  portVersion: string;
  rowVersion?: string;
}
export interface AssignmentInventoryWrite {
  deliveryId: number | null;
  cityId: number | null;
  nodeId: number | null;
  cableId: number | null;
  gcoId: number | null;
  conduitId: number | null;
  fiberColorId: number | null;
  fiberTrayId: number | null;
  ftPlexPortId: number | null;
  statusId: number | null;
  technologyId: number | null;
  equipmentId: number | null;
  equipmentPortId: number | null;
  fiberTrayPiId: number | null;
  fiberTrayPiPortId: number | null;
  clientId: number | null;
  docuOrder: string | null;
  tpClient: string | null;
  rack: string | null;
}
@Injectable({ providedIn: 'root' })
export class AssignmentsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/Assignment`;
  me() {
    return this.http
      .get<{ data: { permissions: string[] } }>(`${environment.apiUrl}/api/Auth/me`)
      .pipe(map((r) => r.data));
  }
  private params(filters: object) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== null && value !== undefined && String(value).trim())
        params = params.set(key[0].toUpperCase() + key.slice(1), String(value).trim());
    }
    return params;
  }
  inventoryOptions(
    resource: string,
    filters: Partial<AssignmentInventoryWrite>,
    page = 1,
    search = '',
  ) {
    return this.http
      .get<{ data: Option[] }>(`${this.base}/inventory-options/${resource}`, {
        params: this.params(filters).set('Page', page).set('PageSize', 50).set('Search', search),
      })
      .pipe(map((r) => r.data));
  }
  updateInventory(id: number, body: AssignmentInventoryWrite) {
    return this.http.put<{ data: number }>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }
  filterOptions(resource: string, filters: AssignmentListFilters, page = 1) {
    return this.http
      .get<{ data: Option[] }>(`${this.base}/filter-options/${resource}`, {
        params: this.params(filters).set('Page', page).set('PageSize', 100),
      })
      .pipe(map((r) => r.data));
  }
  list(page: number, search: string, filters: AssignmentListFilters = {}) {
    return this.http.get<Page<Assignment>>(this.base, {
      params: this.params(filters).set('Page', page).set('PageSize', 12).set('Search', search),
    });
  }
  detail(id: number) {
    return this.http.get<{ data: Assignment }>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }
  delivery(id: number) {
    return this.http
      .get<{ data: DeliveryLookup }>(`${this.base}/deliveries/${id}`)
      .pipe(map((r) => r.data));
  }
  fiberTrays(deliveryId: number, gcoId: number) {
    return this.http
      .get<{ data: Option[] }>(`${this.base}/deliveries/${deliveryId}/gcos/${gcoId}/fiber-trays`)
      .pipe(map((r) => r.data));
  }
  ports(
    deliveryId: number,
    gcoId: number,
    page: number,
    search: string,
    fiberTrayId?: number,
    statusId?: number,
  ) {
    let params = new HttpParams().set('Page', page).set('PageSize', 20).set('Search', search);
    if (fiberTrayId) params = params.set('FiberTrayId', fiberTrayId);
    if (statusId) params = params.set('StatusId', statusId);
    return this.http.get<Page<PortOption>>(
      `${this.base}/deliveries/${deliveryId}/gcos/${gcoId}/ports`,
      { params },
    );
  }
  equipment(deliveryId: number, gcoId: number, fiberTrayId: number, search: string) {
    return this.http.get<Page<Option>>(
      `${this.base}/deliveries/${deliveryId}/gcos/${gcoId}/fiber-trays/${fiberTrayId}/equipment`,
      { params: new HttpParams().set('Search', search).set('PageSize', 20) },
    );
  }
  options() {
    return this.http
      .get<{ data: { statuses: (Option & { requiresEquipment?: boolean })[] } }>(
        `${this.base}/form-options`,
      )
      .pipe(map((r) => r.data));
  }
  save(id: number | null, body: AssignmentWrite) {
    return id === null
      ? this.http.post<{ data: number }>(this.base, body).pipe(map((r) => r.data))
      : this.http.put<{ data: number }>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }
  deactivate(id: number, rowVersion: string) {
    return this.http.delete<void>(`${this.base}/${id}`, { body: { rowVersion } });
  }
}
