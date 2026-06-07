import { Controller, Get, Query } from '@nestjs/common';
import { ReportsService, ReportFilter, ReportResponse } from './reports.service';

@Controller('reports')
export class ReportsController {
    constructor(private readonly reportsService: ReportsService) {}

    @Get()
    async getState(
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('ips') ips?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ): Promise<ReportResponse> {
        const filters: ReportFilter = {};

        if (from) filters.from = new Date(from);
        if (to) filters.to = new Date(to);
        if (ips) filters.ips = ips.split(',').map(s => s.trim()).filter(Boolean);
        if (page) filters.page = parseInt(page, 10);
        if (limit) filters.limit = Math.min(parseInt(limit, 10), 100); //максимум 100 IP на страницу

        return this.reportsService.getCurrentState(filters);
    }

    @Get('stats')
    async stats() {
        return this.reportsService.getStatistics();
    }
}
