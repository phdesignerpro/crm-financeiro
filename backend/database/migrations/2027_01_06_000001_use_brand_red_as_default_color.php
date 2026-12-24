<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', fn (Blueprint $table) => $table->string('primary_color', 7)->default('#d5020a')->change());
        // Só quem nunca escolheu outra cor.
        DB::table('organizations')->where('primary_color', '#7c3aed')->update(['primary_color' => '#d5020a']);
    }

    public function down(): void
    {
        Schema::table('organizations', fn (Blueprint $table) => $table->string('primary_color', 7)->default('#7c3aed')->change());
    }
};
