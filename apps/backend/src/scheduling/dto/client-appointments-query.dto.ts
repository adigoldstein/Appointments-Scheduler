import { IsIn } from 'class-validator';
import { ClientAppointmentsQuery, ClientAppointmentsScope } from '@app/shared/types';

export class ClientAppointmentsQueryDto implements ClientAppointmentsQuery {
  @IsIn(['upcoming', 'past'])
  scope!: ClientAppointmentsScope;
}
