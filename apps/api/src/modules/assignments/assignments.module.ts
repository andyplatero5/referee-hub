import { Module } from '@nestjs/common';
import { AssignmentsController, MatchAssignmentsController } from './assignments.controller';
import { AssignmentsRepository } from './assignments.repository';
import { AssignmentsService } from './assignments.service';

// No importa MatchesModule: MatchesModule importa este para revalidar la terna al editar un
// partido, y así no hay dependencia circular. Lee y escribe el partido con su propio repositorio
// porque debe hacerlo dentro de la misma transacción que la designación.
@Module({
  controllers: [MatchAssignmentsController, AssignmentsController],
  providers: [AssignmentsService, AssignmentsRepository],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
