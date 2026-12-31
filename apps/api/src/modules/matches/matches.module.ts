import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module';
import { TeamsModule } from '../teams/teams.module';
import { VenuesModule } from '../venues/venues.module';
import { MatchesController } from './matches.controller';
import { MatchesRepository } from './matches.repository';
import { MatchesService } from './matches.service';

@Module({
  imports: [TeamsModule, VenuesModule, CategoriesModule],
  controllers: [MatchesController],
  providers: [MatchesService, MatchesRepository],
  exports: [MatchesRepository],
})
export class MatchesModule {}
