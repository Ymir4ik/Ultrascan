import { exec, ExecOptions } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface ExecResult {
    stdout: string;
    stderr: string;
}

export class ShellUtil {
    /**
     * Выполняет shell-команду с таймаутом и ограничением буфера.
     * При ошибке выбрасывает исключение с подробным описанием.
     */
    static async execute(
        command: string,
        options: { timeoutMs?: number; cwd?: string } = {},
    ): Promise<ExecResult> {
        const { cwd } = options;
        const timeoutMs = Number(options.timeoutMs ?? 60000);

        try {
            const execOptions: ExecOptions & { windowsHide?: boolean } = {
                timeout: timeoutMs,
                cwd,
                maxBuffer: 10 * 1024 * 1024, // 10 МБ
                shell: true as any,
                windowsHide: true,
            };

            const { stdout, stderr } = await execAsync(command, execOptions as any) as any;

            return {
                stdout: stdout ? stdout.toString() : '',
                stderr: stderr ? stderr.toString() : '',
            };
        } catch (error: any) {
            console.error('ShellUtil: Ошибка выполнения команды:', {
                command,
                message: error.message,
                stdout: error.stdout?.toString().substring(0, 500),
                stderr: error.stderr?.toString().substring(0, 500),
                code: error.code,
                signal: error.signal,
            });

            throw new Error(
                `Команда "${command}" завершилась с ошибкой: ${error.message}\n` +
                `stdout: ${error.stdout?.toString() ?? ''}\n` +
                `stderr: ${error.stderr?.toString() ?? ''}`,
            );
        }
    }

    //Проверяет, является ли строка IPv4-адресом.
    static isIpAddress(input: string): boolean {
        return /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(input);
    }

    //Резолвит доменное имя в IPv4-адрес через nslookup.
    static async resolveDomainToIp(domain: string): Promise<string> {
        //Защита от shell-инъекции
        if (!/^[a-zA-Z0-9.\-]+$/.test(domain)) {
            throw new Error(`Недопустимые символы в имени домена: ${domain}`);
        }

        try {
            const result = await ShellUtil.execute(`nslookup ${domain}`);

            const lines = result.stdout.split('\n');
            const addressLines = lines
                .map(l => l.trim())
                .filter(l => l.toLowerCase().startsWith('address:'))
                .filter(l => !l.includes('#'));

            for (const line of addressLines) {
                const ip = line.split(':')[1]?.trim();
                if (ip && ShellUtil.isIpAddress(ip) && !ip.startsWith('127.')) {
                    return ip;
                }
            }
        } catch {
            //Если nslookup не сработал — пробую ping
        }

        //Запасной вариант: извлекаю IP из первой строки ping
        try {
            const result = await ShellUtil.execute(`ping -c 1 ${domain}`);
            const match = result.stdout.match(/\((\d+\.\d+\.\d+\.\d+)\)/);
            if (match?.[1]) return match[1];
        } catch {
            //Оба варианта не дали результата
        }

        throw new Error(`Не удалось разрешить домен: ${domain}`);
    }

    /**
     * Проверяет доступность хоста через ping.
     * true - хост ответил, false - нет.
     */
    static async checkHostReachable(ip: string, timeoutMs = 5000): Promise<boolean> {
        // Защита от shell-инъекции: только валидный IP
        if (!ShellUtil.isIpAddress(ip)) {
            return false;
        }

        try {
            const platform = process.platform;
            const command = platform === 'win32'
                ? `ping -n 1 -w ${timeoutMs} ${ip}`
                : `ping -c 1 -W ${Math.ceil(timeoutMs / 1000)} ${ip}`;

            await ShellUtil.execute(command, { timeoutMs: timeoutMs + 2000 });
            return true;
        } catch {
            return false;
        }
    }
}
