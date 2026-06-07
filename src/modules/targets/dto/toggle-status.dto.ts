import { IsBoolean, IsString, IsNotEmpty } from 'class-validator';

export class ToggleStatusDto {
    //IP-адрес или доменное имя цели
    @IsString()
    @IsNotEmpty()
    identifier: string;

    //true — включить, false — отключить
    @IsBoolean()
    isActive: boolean;
}
