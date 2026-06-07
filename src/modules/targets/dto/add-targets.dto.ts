import { IsArray, IsString, IsOptional } from 'class-validator';

export class AddTargetsDto {
    //Список ресурсов: IP-адреса или доменные имена
    @IsArray()
    @IsString({ each: true })
    resources: string[];

    @IsOptional()
    @IsString()
    description?: string;
}
