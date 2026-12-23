<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Audit;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\ValidationException;

class OrganizationController extends Controller
{
    /** Lido a cada uso: a instância do controlador pode sobreviver a mais de uma requisição. */
    private function context(): CurrentOrganization
    {
        return app(CurrentOrganization::class);
    }

    public function show()
    {
        Gate::authorize('organization.view');

        return $this->context()->get()->toPublicArray();
    }

    public function update(Request $request)
    {
        Gate::authorize('organization.manage');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'primary_color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'timezone' => ['required', 'timezone:all'],
        ]);

        $organization = $this->context()->get();
        $organization->fill($data);
        $changed = array_keys($organization->getDirty());
        $organization->save();

        Audit::record('organization.updated', $organization, ['campos' => $changed]);

        return $organization->toPublicArray();
    }

    public function logo()
    {
        $path = $this->context()->get()->logo_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, 'logo.png', ['Content-Type' => 'image/png']);
    }

    public function storeLogo(Request $request)
    {
        Gate::authorize('organization.manage');

        $request->validate([
            'logo' => [
                'required',
                File::types(['png', 'jpg', 'jpeg', 'webp'])->max(1024),
                'dimensions:max_width=2000,max_height=2000',
            ],
        ]);

        // Regrava como PNG: descarta metadados e qualquer conteúdo embutido no arquivo original.
        $image = @imagecreatefromstring($request->file('logo')->get());

        if ($image === false) {
            throw ValidationException::withMessages(['logo' => 'Não foi possível ler a imagem.']);
        }

        imagesavealpha($image, true);
        ob_start();
        imagepng($image);
        $png = ob_get_clean();

        $organization = $this->context()->get();
        $path = "organizations/{$organization->id}/logo.png";
        Storage::disk('local')->put($path, $png);

        $organization->logo_path = $path;
        $organization->updated_at = now();
        $organization->save();

        Audit::record('organization.logo_updated', $organization);

        return $organization->toPublicArray();
    }

    public function destroyLogo()
    {
        Gate::authorize('organization.manage');

        $organization = $this->context()->get();

        if ($organization->logo_path) {
            Storage::disk('local')->delete($organization->logo_path);
            $organization->logo_path = null;
            $organization->save();
            Audit::record('organization.logo_removed', $organization);
        }

        return $organization->toPublicArray();
    }
}
