import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Param,
    Body,
    Query,
} from '@nestjs/common';
import { TargetsService } from './targets.service';
import { AddTargetsDto } from './dto/add-targets.dto';
import { ToggleStatusDto } from './dto/toggle-status.dto';
import { Target } from './entities/target.entity';

@Controller('targets')
export class TargetsController {
    constructor(private readonly targetsService: TargetsService) {}

    @Post()
    async add(@Body() dto: AddTargetsDto) {
        return this.targetsService.addTargets(dto.resources);
    }

    @Get()
    async list(@Query('active') active?: string): Promise<Target[]> {
        if (active === 'true') {
            return this.targetsService.getActiveTargets();
        }
        return this.targetsService.getAllTargets();
    }

    @Patch('toggle')
    async toggle(@Body() dto: ToggleStatusDto) {
        return this.targetsService.toggleStatus(dto.identifier, dto.isActive);
    }

    @Delete(':id')
    async remove(@Param('id') id: string) {
        await this.targetsService.deleteTarget(+id);
        return { success: true };
    }
}
